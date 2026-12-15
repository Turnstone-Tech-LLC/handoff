// Run after all timed executions. Never include raw command logs in this summary.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { snapshot } from '../../src/controller.mjs'
import { digest } from '../../src/session.mjs'
import { judge } from './judge.mjs'
import { replay } from './replay.mjs'
import { resilience } from './resilience.mjs'

const rows = []
const baseline = snapshot('benchmark/fulfillment/app').id
for (const id of ['split', 'report', 'refund']) {
  for (const group of ['A', 'C']) {
    const dir = join(process.argv[2], id + '-' + group)
    const d = JSON.parse(readFileSync(join(dir, 'result.json')))
    const work = join(dir, 'work'),
      base = join(dir, 'base')
    assert.equal(d.id, id)
    assert.equal(d.group, group)
    assert.equal(d.base, baseline)
    assert.equal(snapshot(base).id, baseline)
    assert.equal(snapshot(work).id, d.candidate)
    assert.equal(d.evaluator, digest('benchmark/fulfillment/judge.mjs'))
    assert.deepEqual(judge(work, id), d.result)
    assert(!d.error)
    const original = replay(work, base),
      current = replay(work, work)
    const probes = resilience(work, id)
    rows.push({
      id,
      group,
      model: d.model,
      effort: d.effort,
      baseline,
      candidate: d.candidate,
      evaluator: d.evaluator,
      stage: d.stage,
      correct: d.result.correct,
      roles: d.calls.map((c) => c.role),
      agentMs: d.agentMs,
      wallMs: d.wallMs,
      input: d.input,
      cached: d.cached,
      output: d.output,
      builds: d.workflow?.builds ?? null,
      retries: d.retries,
      original,
      current,
      probes,
    })
  }
}
assert.equal(new Set(rows.map((r) => JSON.stringify([r.model, r.effort]))).size, 1)
console.log(JSON.stringify(rows, null, 2))
