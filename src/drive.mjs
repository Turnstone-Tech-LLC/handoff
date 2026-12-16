// The transport owns process isolation. Each call returns one response for one role.
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { record, assertPinned, fail, snapshot } from './controller.mjs'
import { save, verify } from './session.mjs'

const format = {
  plan: 'note, criteria, level (none|test-only|light|full)',
  skeptic: 'note, accept (boolean)',
  build: 'note (summary or full answer), cause, focus',
  review: 'why, accept (boolean)',
  eval: 'note, fit (appropriate|too-light|too-heavy|unknown), gap, next',
}

export async function drive(s, dir, adapter, invoke) {
  const base = join(dir, 'base'),
    work = join(dir, 'work')
  while (format[s.stage] || s.stage === 'verify') {
    const role = s.stage
    try {
      if (role === 'verify') {
        await verify(s, dir, adapter)
      } else {
        const last = s.events.at(-1)
        const plan = s.events.findLast((e) => e.stage === 'plan')
        const context = { request: s.task.intent, role, format: format[role] }
        if (role !== 'plan') context.criteria = plan.criteria
        if (role === 'plan') {
          context.minimum = s.selection?.level ?? (s.task.regression ? 'full' : s.task.minimum)
          context.allowAnswer = s.task.allowAnswer === true
          if (s.task.presetCriteria) context.intakeCriteria = s.task.presetCriteria
          if (last) context.objection = last.note
        }
        if (role === 'skeptic')
          Object.assign(context, { level: s.raised || s.level, diff: s.raised ? s.diff : undefined })
        if (role === 'build') {
          context.feedback = last?.stage === 'plan' ? undefined : last
          if (s.task.allowKeep) {
            context.allowKeep = true
            context.format += ', keep (boolean, true only to recommend leaving every file unchanged)'
          }
        }
        if (role === 'review' || role === 'eval') {
          context.diff = s.diff
          const gate = s.events.findLast((e) => e.evidence)
          context.evidence = gate.evidence
          context.level = gate.level
          if (gate.reviewReason) context.reviewReason = gate.reviewReason
          if (gate.keep) context.keep = true
          if (gate.answer || gate.keep) context.answer = s.events.findLast((e) => e.stage === 'build').note
        }
        if (role === 'eval') {
          context.history = s.events.map(({ diff, evidence, ...event }) => ({
            ...event,
            failures: evidence?.filter((check) => !check.pass).map((check) => check.detail),
          }))
        }
        const call = async (name) => {
          if (role !== 'build') assertPinned(s, base, work)
          const before = snapshot(work).id
          const call = {
            role,
            name,
            attempt: role === 'build' ? s.attempts + 1 : s.attempts,
            model: null,
            effort: null,
            input: null,
            output: null,
            cached: null,
            ok: false,
          }
          const started = performance.now()
          // Only the trusted transport reports usage. Never read it from agent prose.
          function measure(data) {
            for (const key of ['input', 'output', 'cached']) {
              if (Number.isSafeInteger(data[key]) && data[key] >= 0) call[key] = data[key]
            }
            for (const key of ['model', 'effort']) if (typeof data[key] === 'string') call[key] = data[key]
          }
          try {
            const result = await invoke(
              structuredClone({ ...context, name }),
              work,
              measure,
              structuredClone(s.selection),
            )
            if (role !== 'build') {
              assert.equal(snapshot(work).id, before, 'read-only role changed work')
              assertPinned(s, base, work)
            }
            if (role === 'review') {
              assert.equal(typeof result.accept, 'boolean')
              assert(typeof result.why === 'string' && result.why.trim(), 'review reason required')
            }
            call.ok = true
            return {
              ...result,
              tokens: call.input != null && call.output != null ? call.input + call.output : null,
            }
          } finally {
            call.ms = Math.round(performance.now() - started)
            s.calls ??= []
            s.calls.push({ ...call })
          }
        }
        if (role === 'review') {
          const votes = []
          let tokens = 0
          for (const name of s.reviewers ?? s.task.reviewers ?? ['Reviewer']) {
            const { accept, why, tokens: usage } = await call(name)
            tokens = tokens !== null && Number.isSafeInteger(usage) && usage >= 0 ? tokens + usage : null
            votes.push({ name, accept, why })
          }
          record(s, role, {
            candidate: s.candidate,
            attempt: s.attempts,
            votes,
            tokens,
            note: 'Independent review',
          })
        } else record(s, role, await call(role))
      }
    } catch (err) {
      if (s.calls?.at(-1)?.role === role) s.calls.at(-1).ok = false
      fail(s, err.message || 'Role execution failed')
    }
    save(dir, s)
  }
  return s
}
