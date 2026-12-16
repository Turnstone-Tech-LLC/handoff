// Adapter for a subscription CLI with exec --json events. Keep raw events private.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { performance } from 'node:perf_hooks'

const fields = {
  plan: { note: 'string', criteria: 'string', level: ['none', 'test-only', 'light', 'full'] },
  skeptic: { note: 'string', accept: 'boolean' },
  build: { note: 'string', cause: 'string', focus: 'string' },
  review: { why: 'string', accept: 'boolean' },
  eval: {
    note: 'string',
    fit: ['appropriate', 'too-light', 'too-heavy', 'unknown'],
    gap: 'string',
    next: 'string',
  },
}

export function responseSchema(role, { allowKeep } = {}) {
  const spec = role === 'build' && allowKeep ? { ...fields.build, keep: 'boolean' } : fields[role]
  return {
    type: 'object',
    additionalProperties: false,
    required: Object.keys(spec),
    properties: Object.fromEntries(
      Object.entries(spec).map(([key, value]) => [
        key,
        Array.isArray(value) ? { type: 'string', enum: value } : { type: value },
      ]),
    ),
  }
}

export function transport(command, model, deadline, calls, effort = 'medium') {
  if (!['low', 'medium', 'high'].includes(effort)) throw Error('Unsupported effort')
  function execute(context, work) {
    const role = context.role
    const editable = ['direct', 'build'].includes(role)
    const prompt =
      role === 'direct'
        ? context.request
        : context.request +
          '\n\nHandoff role: ' +
          role +
          '. ' +
          {
            plan: 'Inspect the original app. Propose a proportional tier and observable criteria limited to the request and existing behavior. Do not prescribe implementation details or implement.',
            skeptic:
              'Check the criteria against the request and original app. Reject invented features or other material issues.',
            build:
              'Fulfill only the request. Apply edits here if needed. Address feedback directly in the result.',
            review:
              'Independently assess the result against the request. Flag unrelated additions. Explain material objections and distinguish optional improvements.',
            eval: 'Assess verification fit, unnecessary work, missing evidence and a future check.',
          }[role] +
          (role === 'review' && context.keep
            ? ' The implementer changed nothing and recommends keeping the code. Accept only if that is the best response to the request.'
            : '') +
          '\nReturn just one flat JSON object. Use nonempty strings except where marked. Keys: ' +
          context.format +
          '\n' +
          JSON.stringify({ ...context, format: undefined, request: undefined, role: undefined })
    const args = [
      'exec',
      '--ignore-user-config',
      '--ephemeral',
      '--skip-git-repo-check',
      '-c',
      'features.multi_agent=false',
      '-c',
      'model_reasoning_effort=' + JSON.stringify(effort),
      '-c',
      'developer_instructions="Work only inside this folder. No delegation, network, installs or external services. Leave no temporary files."',
      '--sandbox',
      editable ? 'workspace-write' : 'read-only',
      '--json',
      '-m',
      model,
      '-',
    ]
    const start = performance.now()
    if (start >= deadline) throw Error('Execution budget exhausted')
    const scratch = mkdtempSync(tmpdir() + '/role-')
    let proc
    try {
      if (role !== 'direct') {
        const schema = scratch + '/response.json'
        writeFileSync(schema, JSON.stringify(responseSchema(role, context)))
        args.splice(-1, 0, '--output-schema', schema)
      }
      proc = spawnSync(command, args, {
        cwd: work,
        input: prompt,
        encoding: 'utf8',
        timeout: Math.ceil(deadline - start),
        maxBuffer: 8 * 1024 * 1024,
      })
    } finally {
      rmSync(scratch, { recursive: true })
    }
    const call = {
      role,
      ms: Math.round(performance.now() - start),
      input: null,
      output: null,
      cached: null,
      commands: [],
    }
    calls.push(call)
    let answer
    for (const line of proc.stdout?.trim().split('\n') ?? []) {
      if (!line) continue
      const e = JSON.parse(line)
      if (e.type === 'turn.completed') {
        call.input = e.usage.input_tokens ?? null
        call.output = e.usage.output_tokens ?? null
        call.cached = e.usage.cached_input_tokens ?? null
      }
      if (e.type !== 'item.completed') continue
      if (e.item.type === 'command_execution')
        call.commands.push({ command: e.item.command, exit: e.item.exit_code })
      if (e.item.type === 'agent_message') answer = e.item.text
    }
    if (proc.status !== 0 || !answer) {
      console.error(proc.error?.message, proc.stderr?.slice(-500))
      throw Error('No completed response for ' + role)
    }
    if (role === 'direct') return answer
    return JSON.parse(
      answer
        .trim()
        .replace(/^\x60{3}(?:json)?\s*/, '')
        .replace(/\x60{3}$/, ''),
    )
  }
  return (context, work, measure) => {
    const before = calls.length
    try {
      return execute(context, work)
    } finally {
      if (calls.length > before) measure?.({ ...calls.at(-1), model, effort })
    }
  }
}
