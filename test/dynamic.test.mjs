import { render } from '../src/report.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start, choose, record, check, challenge, assertPinned } from '../src/controller.mjs'

const pass = () => ({ ok: true, detail: 'Behavior preserved' })
const approvePlan = { note: 'Scope checked', accept: true }

function fixture(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dynamic-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const base = join(dir, 'base')
  const work = join(dir, 'work')
  for (const path of [base, work]) {
    mkdirSync(path)
    writeFileSync(join(path, 'sum.js'), 'export const sum = (a,b) => a+b')
  }
  const s = start(
    {
      title: 'Sum',
      intent: 'Improve readability',
      mode: 'dynamic',
      kind: 'refactor',
      minimum: 'test-only',
      ...options,
    },
    base,
  )
  const adapter = {
    minimum: () => 'test-only',
    build: (files) => files,
    test: pass,
    smoke: pass,
    acceptance: pass,
    reviewReason: () => null,
  }
  const verify = () => check(s, base, work, adapter)
  const edit = (body) => writeFileSync(join(work, 'sum.js'), body)
  function submit(body = 'export const sum = (a, b) => a + b') {
    edit(body)
    record(s, 'build', { note: 'Formatted sum', cause: 'Spacing', focus: 'Addition' })
    verify()
  }
  return { s, adapter, submit, verify, edit, base, work }
}

test('dynamic refactor hands a checked first attempt directly to the unsigned reader', (t) => {
  const { s, adapter, submit, edit, base, work } = fixture(t)
  assert.equal(s.stage, 'build')
  adapter.reviewReason = (changed, task) => {
    assert.deepEqual(changed, ['sum.js'])
    assert.deepEqual(task, s.task)
    return null
  }
  submit()
  assert.equal(s.stage, 'human')
  const gate = s.events.find((e) => e.stage === 'verify')
  assert.equal(gate.candidate, s.candidate)
  assert.equal(gate.pass, true)
  assert.equal(gate.route, 'human')
  assert.equal(s.events.at(-1).fit, 'unknown')
  assert.deepEqual(
    gate.evidence.map((e) => e.key),
    ['test'],
  )
  assert.ok(!s.events.some((e) => e.stage === 'review' || (e.stage === 'eval' && e.source !== 'controller')))
  assert.throws(() => challenge(s, 'approve', 'Checked'), /reviewerKey/)
  edit('changed after verification')
  assert.throws(() => assertPinned(s, base, work), /candidate changed/)
})

for (const [label, options, reason] of [
  ['missing hook', {}, undefined],
  ['sensitive path', {}, () => 'Public API'],
  ['explicit roster', { reviewers: ['Behavior'] }, () => null],
  ['signed decisions', { reviewerKey: 'a'.repeat(64) }, () => null],
]) {
  test('dynamic refactor retains independent review for ' + label, (t) => {
    const { s, adapter, submit } = fixture(t, options)
    if (reason) adapter.reviewReason = reason
    else delete adapter.reviewReason
    submit()
    assert.equal(s.stage, 'review')
    const gate = s.events.at(-1)
    assert.equal(gate.route, 'review')
    assert.ok(gate.reviewReason)
    if (label === 'sensitive path') assert.equal(gate.reviewReason, 'Public API')
  })
}

test('passing on retry cannot erase a failed check in dynamic mode', (t) => {
  const { s, adapter, submit } = fixture(t)
  adapter.test = () => ({ ok: false, detail: 'Wrong result' })
  submit('export const sum = (a, b) => a - b')
  assert.equal(s.stage, 'build')
  assert.equal(s.events.at(-1).pass, false)
  adapter.test = pass
  submit()
  assert.equal(s.stage, 'review')
})

test('a raised floor requires skepticism, the extra probe and independent review', (t) => {
  const { s, adapter, submit, verify } = fixture(t)
  adapter.minimum = () => 'light'
  submit()
  assert.equal(s.stage, 'skeptic')
  record(s, 'skeptic', approvePlan)
  verify()
  assert.equal(s.stage, 'review')
  assert.deepEqual(
    s.events.at(-1).evidence.map((e) => e.key),
    ['test', 'smoke'],
  )
})

for (const kind of ['critical', 'architecture']) {
  test('dynamic ' + kind + ' pauses for intake and runs the full panel', (t) => {
    const { s, submit } = fixture(t, { kind })
    assert.equal(s.stage, 'intake')
    choose(s, { action: 'accept', reason: 'Scope confirmed' })
    assert.deepEqual(s.selection.roles, ['plan', 'skeptic', 'build', 'review', 'eval'])
    record(s, 'plan', { level: 'test-only', criteria: 'Preserve sums', note: 'Check behavior' })
    assert.equal(s.level, 'full')
    record(s, 'skeptic', approvePlan)
    submit()
    assert.deepEqual(
      s.events.at(-1).evidence.map((e) => e.key),
      ['test', 'smoke', 'acceptance'],
    )
    record(s, 'review', {
      note: 'Checked sum',
      candidate: s.candidate,
      votes: [{ name: 'Behavior', accept: true, why: 'Same results' }],
    })
    assert.equal(s.stage, 'eval')
  })
}
for (const [accepts, stage] of [
  [[true, true], 'human'],
  [[true, true, false], 'eval'],
]) {
  test('dynamic review with votes ' + accepts + ' continues to ' + stage, (t) => {
    const { s, adapter, submit } = fixture(t)
    adapter.reviewReason = () => 'Public API'
    submit()
    record(s, 'review', {
      note: 'Checked sum',
      candidate: s.candidate,
      votes: accepts.map((accept, i) => ({ name: 'Reviewer ' + i, accept, why: 'Compared results' })),
    })
    assert.equal(s.stage, stage)
    if (stage === 'human') assert.equal(s.events.at(-1).source, 'controller')
  })
}

test('dynamic review after rework still gets a separate evaluation', (t) => {
  const { s, adapter, submit } = fixture(t)
  adapter.test = () => ({ ok: false, detail: 'Wrong result' })
  submit('export const sum = (a, b) => a - b')
  adapter.test = pass
  submit()
  record(s, 'review', {
    note: 'Checked sum',
    candidate: s.candidate,
    votes: [{ name: 'Behavior', accept: true, why: 'Same results' }],
  })
  assert.equal(s.stage, 'eval')
})

test('a malformed or stale scope clearance blocks the run', (t) => {
  for (const stale of [true, false]) {
    const { s, adapter, submit, edit } = fixture(t)
    adapter.reviewReason = () => {
      if (stale) edit('stale')
      return stale ? null : undefined
    }
    submit()
    assert.equal(s.stage, 'blocked')
    assert.equal(s.events.at(-1).infrastructure, true)
    assert.equal(s.events.at(-1).route, undefined)
    assert.equal(s.events.at(-1).reviewReason, undefined)
    assert.doesNotMatch(render(s), /Trusted scope cleared/)
  }
})
