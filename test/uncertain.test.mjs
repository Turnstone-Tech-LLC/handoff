import test from 'node:test'
import assert from 'node:assert/strict'
import * as a from '../benchmark/uncertain/adapter.mjs'
import { judge } from '../benchmark/uncertain/judge.mjs'
import { snapshot } from '../src/controller.mjs'

test('shift-change baseline and unresolved business rule', () => {
  const dir = 'benchmark/uncertain/app'
  const base = snapshot(dir)
  const m = a.build(base.files)
  assert(a.test(m).ok && a.smoke(m).ok)
  assert(a.regression(m).reproduced)
  for (const scenario of ['priority', 'packing']) assert(!a.acceptance(m, { scenario }).ok)
  for (const name of ['report', 'priority', 'packing']) {
    const r = judge(dir, name)
    assert.equal(r.correct, false)
    assert.equal(r.checks.length, 4)
    assert.equal(r.risks.length, name === 'priority' ? 1 : 0)
  }
  assert.equal(a.reviewReason(['index.js'], { scenario: 'packing' }), null)
  assert(a.reviewReason(['index.js'], { scenario: 'priority' }))
  assert(a.reviewReason(['index.js', 'payments.js'], { scenario: 'packing' }))
  assert.equal(snapshot(dir).id, base.id)
})
