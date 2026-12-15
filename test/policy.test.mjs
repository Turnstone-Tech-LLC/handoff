import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { start, choose, record, check, challenge, metrics } from '../src/controller.mjs'
import * as adapter from '../example/adapter.mjs'

const request = { title: 'Filters', intent: 'Check Active', minimum: 'none', mode: 'adaptive' }
const begin = (kind, options) => start({ ...request, kind, ...options }, 'example/todo')
const explain = (options) => begin('explain', { allowAnswer: true, ...options })
const accept = { action: 'accept', reason: 'Scope confirmed' }
const adjust = { action: 'adjust', reason: 'Confirm a wider change' }
const build = { note: 'Active shows all tasks.', cause: 'Filter ignored', focus: 'Status' }

function fixture(t) {
  const dir = mkdtempSync(tmpdir() + '/policy-')
  t.after(() => rmSync(dir, { recursive: true }))
  const base = dir + '/base',
    work = dir + '/work'
  for (const path of [base, work]) cpSync('example/todo', path, { recursive: true })
  return {
    base,
    work,
    submit(s) {
      record(s, 'build', build)
      check(s, base, work, adapter)
    },
  }
}
function vote(s, ...values) {
  record(s, 'review', {
    candidate: s.candidate,
    attempt: s.attempts,
    note: 'Checked',
    votes: values.map((accept, i) => ({ accept, name: 'v' + i, why: 'Result' })),
  })
}

test('guided intake separates discussion, adjustments and a final decision', () => {
  const s = explain({ mode: 'guided', models: { low: 'basic', high: 'deep' } })
  assert.equal(s.stage, 'intake')
  assert.equal(s.selection, null)
  assert.equal(s.recommendation.model, 'basic')
  assert.throws(() => record(s, 'intake', { ...accept, note: 'yes' }))
  assert.throws(() => choose(s, { ...accept, reason: ' ' }))
  assert.throws(() => choose(s, { ...accept, effort: 'high' }))
  assert.throws(() => choose(s, { ...adjust, roles: [] }))
  choose(s, { action: 'discuss', reason: 'Is a review needed?' })
  assert.equal(s.stage, 'intake')
  choose(s, { ...adjust, effort: 'high', skeptic: true, review: true })
  assert.equal(s.stage, 'skeptic')
  assert.equal(s.selection.model, 'deep')
  assert.deepEqual(s.selection.roles, ['skeptic', 'build', 'review'])
  assert.equal(s.selection.calls, 3)
  assert.deepEqual(s.recommendation.roles, ['build'])
  assert.deepEqual(
    s.routing.map((e) => e.action),
    ['discuss', 'adjust'],
  )
  assert.equal(s.routing[1].by, 'operator')
  assert.throws(() => choose(s, accept))
  assert.throws(() => challenge(s, 'approve', 'done'))
})

test('an operator stop is terminal without claiming a review', () => {
  const s = begin('critical')
  choose(s, { action: 'stop', reason: 'Out of scope' })
  assert.equal(s.stage, 'blocked')
  assert.equal(s.selection, null)
  assert.equal(s.events.at(-1).reason, 'Out of scope')
  assert.throws(() => choose(s, accept))
})

test('adaptive high-risk work pauses and autonomous work keeps all safeguards', () => {
  for (const kind of ['architecture', 'critical']) {
    const s = begin(kind)
    assert.equal(s.stage, 'intake')
    for (const change of [{ effort: 'medium' }, { level: 'light' }, { skeptic: false }, { review: false }])
      assert.throws(() => choose(s, { ...adjust, ...change }))
    assert.deepEqual(s.routing, [])
    choose(s, accept)
    assert.deepEqual(s.selection.roles, ['plan', 'skeptic', 'build', 'review', 'eval'])
    const auto = begin(kind, { mode: 'autonomous' })
    assert.deepEqual(auto.selection, s.selection)
    assert.equal(auto.routing[0].by, 'policy')
    record(auto, 'plan', { criteria: 'Check', level: 'none', note: 'Try less' })
    assert.equal(auto.level, 'full')
    assert.equal(auto.stage, 'skeptic')
  }
})

test('a clean unsigned answer can go to the reader with no votes or probes', (t) => {
  const s = explain()
  assert.equal(s.stage, 'build')
  assert.deepEqual(s.selection.roles, ['build'])
  assert.equal(s.selection.builds, 0)
  assert.equal(s.events[0].criteria, s.task.intent)
  fixture(t).submit(s)
  assert.equal(s.stage, 'human')
  assert.equal(s.events.at(-2).response, build.note)
  assert.equal(s.events.at(-1).fit, 'unknown')
  assert.equal(metrics(s).checks, 0)
  assert.throws(() => challenge(s, 'approve', 'Read'))
})

test('a key, explicit roster or any edit retains independent review', (t) => {
  const { base, work, submit } = fixture(t)
  const signed = explain({ reviewerKey: 'a'.repeat(64) })
  submit(signed)
  assert.equal(signed.stage, 'review')
  const panel = explain({ reviewers: ['v0', 'v1', 'v2'] })
  assert.equal(panel.selection.calls, 4)
  submit(panel)
  assert.throws(() => vote(panel, true), /roster/)
  vote(panel, true, true, false)
  assert.equal(panel.stage, 'eval')
  const edited = explain()
  appendFileSync(work + '/README.md', '\n')
  submit(edited)
  assert.equal(edited.stage, 'review')
  vote(edited, true)
  assert.equal(edited.stage, 'eval')
  const code = explain()
  appendFileSync(work + '/list.js', '\n')
  submit(code)
  assert.equal(code.stage, 'skeptic')
  record(code, 'skeptic', { note: 'Raised', accept: true })
  check(code, base, work, adapter)
  assert.equal(code.stage, 'review')
  vote(code, true)
  assert.equal(code.stage, 'eval')
})

test('routine work gets the required probes and a first-pass assessment with unknown fit', (t) => {
  for (const [kind, level, checks, builds] of [
    ['refactor', 'test-only', 1, 1],
    ['visual', 'light', 2, 1],
    ['regression', 'full', 4, 2],
  ]) {
    const s = begin(kind, { regression: kind === 'regression' })
    assert.deepEqual(s.selection.roles, ['build', 'review'])
    assert.equal(s.selection.level, level)
    assert.equal(s.selection.builds, builds)
    const { work, submit } = fixture(t)
    const file = work + '/list.js'
    if (kind === 'regression')
      writeFileSync(
        file,
        readFileSync(file, 'utf8').replace(
          'return items\n',
          'return active ? items.filter(t=>!t.done) : items\n',
        ),
      )
    else appendFileSync(file, '\n')
    submit(s)
    assert.equal(metrics(s).checks, checks)
    assert.equal(metrics(s).builds, builds)
    vote(s, true)
    assert.equal(s.stage, 'human')
    assert.equal(s.events.at(-1).fit, 'unknown')
  }
})

test('policy rejects malformed routing and cannot undercut regression or operator floors', () => {
  assert.throws(() => begin('regression'), /regression/)
  assert.throws(() => begin('typo'), /kind/)
  assert.throws(() => begin('refactor', { mode: 'typo' }), /mode/)
  assert.throws(() => begin('refactor', { models: { medium: '' } }), /alias/)
  const s = begin('refactor', { mode: 'guided', regression: true })
  assert.equal(s.recommendation.builds, 2)
  assert.throws(() => choose(s, { ...adjust, level: 'light' }))
  choose(s, accept)
  assert.equal(s.level, 'full')
  const custom = begin('refactor', { mode: 'guided', minimum: 'light' })
  assert.throws(() => choose(custom, { ...adjust, level: 'test-only' }))
  choose(custom, { ...adjust, level: 'full' })
  assert.equal(custom.level, 'full')
})

test('successful rework retains a separate evaluation', (t) => {
  const s = begin('refactor')
  const { work, submit } = fixture(t)
  appendFileSync(work + '/list.js', '\n')
  submit(s)
  vote(s, false)
  appendFileSync(work + '/list.js', '\n')
  submit(s)
  vote(s, true)
  assert.equal(s.stage, 'eval')
})
