import { test } from 'node:test'
import assert from 'node:assert/strict'
import { snapshot } from '../src/controller.mjs'
import { judge } from '../benchmark/fulfillment/judge.mjs'
import * as adapter from '../benchmark/fulfillment/adapter.mjs'
import { replay } from '../benchmark/fulfillment/replay.mjs'

const dir = 'benchmark/fulfillment/app'
test('baseline tests pass while each new capability is absent', () => {
  const base = snapshot(dir)
  const m = adapter.build(base.files)
  assert(adapter.test(m).ok && adapter.smoke(m).ok)
  for (const scenario of ['report', 'refund']) {
    const result = adapter.regression(m, { scenario })
    assert(!result.ok && result.reproduced)
  }
  assert(!adapter.acceptance(m).ok)
  assert.equal(replay(dir, dir).tests, 3)
  for (const scenario of ['refund', 'report', 'split']) {
    const r = judge(dir, scenario)
    assert.equal(r.correct, false)
    assert.deepEqual(
      r.checks.map((c) => c.pass),
      [true, true, false, false, false, false],
    )
    assert.deepEqual(r.risks, [])
  }
  assert.equal(snapshot(dir).id, base.id)
})
