// Summarize saved evidence without including command logs or implementation responses.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { snapshot } from '../../src/controller.mjs'
import { digest } from '../../src/session.mjs'
import { judge } from './judge.mjs'

const baseline = snapshot('benchmark/uncertain/app').id
const rows = []
for (const id of ['morning', 'packing', 'priority']) {
  let request
  for (const group of ['A', 'C', 'D']) {
    const dir = join(process.argv[2], id + '-' + group)
    const d = JSON.parse(readFileSync(join(dir, 'result.json')))
    request ??= d.request
    assert.deepEqual([d.id, d.group, d.request, d.base], [id, group, request, baseline])
    assert.equal(snapshot(join(dir, 'base')).id, baseline)
    assert.equal(snapshot(join(dir, 'work')).id, d.candidate)
    assert.equal(d.evaluator, digest('benchmark/uncertain/judge.mjs'))
    assert.deepEqual(d.result, judge(join(dir, 'work'), id === 'morning' ? 'report' : id))
    if (group !== 'A') assert.equal(d.workflow.adapter, digest('benchmark/uncertain/adapter.mjs'))
    rows.push({
      id,
      group,
      request,
      baseline,
      candidate: d.candidate,
      evaluator: d.evaluator,
      model: d.model,
      effort: d.effort,
      checks: d.result.checks.map(({ name, pass }) => ({ name, pass })),
      risks: d.result.risks,
      stage: d.stage,
      error: d.error,
      roles: d.calls.map((c) => c.role),
      wallMs: d.wallMs,
      agentMs: d.agentMs,
      input: d.input,
      cached: d.cached,
      output: d.output,
      retries: d.retries,
      builds: d.workflow?.builds ?? null,
      decisions:
        d.workflow?.verification.map(({ attempt, route, reviewReason, pass }) => ({
          attempt,
          route,
          reviewReason,
          pass,
        })) ?? null,
    })
  }
}
assert.equal(new Set(rows.map((r) => JSON.stringify([r.model, r.effort]))).size, 1)
console.log(JSON.stringify(rows, null, 2))
