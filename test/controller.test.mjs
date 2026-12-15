import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, cpSync, writeFileSync, readFileSync, appendFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import {
  start,
  record,
  check,
  challenge,
  decide,
  metrics,
  fingerprint,
  fail,
  assertPinned,
} from '../src/controller.mjs'
import { render } from '../src/report.mjs'
import * as adapter from '../example/adapter.mjs'
const plan = { level: 'full', criteria: 'active only', note: 'fix' }
const build = { note: 'filter', cause: 'ignored', focus: 'keyboard' }
function fixture(t, minimum = 'full', options = {}) {
  const root = mkdtempSync(tmpdir() + '/handoff-'),
    a = root + '/base',
    b = root + '/work'
  t.after(() => rmSync(root, { recursive: true }))
  for (const p of [a, b]) cpSync('example/todo', p, { recursive: true })
  const file = b + '/list.js'
  writeFileSync(
    file,
    readFileSync(file, 'utf8').replace(
      'return items\n',
      'return active ? items.filter(t=>!t.done) : items\n',
    ),
  )
  const s = start(
    { title: '<script>', intent: 'active', minimum, regression: minimum === 'full', ...options },
    a,
  )
  return { s, a, b, file }
}
function ready(t, options) {
  const f = fixture(t, 'full', options),
    { s, a, b } = f
  record(s, 'plan', plan)
  record(s, 'skeptic', { accept: true, note: 'bounded' })
  record(s, 'build', build)
  check(s, a, b, adapter)
  return f
}
function pending(t, keys) {
  const f = ready(t, keys ? { reviewerKey: fingerprint(keys.publicKey) } : {}),
    s = f.s
  record(s, 'review', {
    candidate: s.candidate,
    note: 'split',
    votes: [true, true, false].map((accept, i) => ({ name: 'v' + i, why: 'reason', accept })),
  })
  record(s, 'eval', { note: 'test', fit: 'too-light', gap: 'focus', next: 'keyboard' })
  return f
}
test('two builds for four checks; red base and green work', (t) => {
  const { s } = ready(t)
  assert.equal(metrics(s).checks, 4)
  assert.equal(metrics(s).builds, 2)
  assert.deepEqual(
    s.events.at(-1).evidence.map((e) => e.observed),
    [true, true, false, true],
  )
  assert.equal(metrics(s).tokens, null)
  assert.equal(s.stage, 'review')
})
test('cannot skip controller checks or claim a human action', (t) => {
  const { s } = fixture(t)
  assert.throws(() => record(s, 'plan', { ...plan, by: 'human' }))
  assert.throws(() => record(s, 'verify', { note: 'passed' }))
})
test('third planning rejection blocks', (t) => {
  const { s } = fixture(t)
  for (let i = 0; i < 3; i++) {
    record(s, 'plan', plan)
    record(s, 'skeptic', { accept: false, note: 'scope' })
  }
  assert.equal(s.stage, 'blocked')
})
test('failed checks never reach review', (t) => {
  const { s, a, b, file } = fixture(t)
  record(s, 'plan', plan)
  record(s, 'skeptic', { accept: true, note: 'ok' })
  for (let i = 0; i < 3; i++) {
    appendFileSync(file, '\n')
    record(s, 'build', build)
    check(s, a, b, { ...adapter, test: () => ({ ok: false, detail: 'red' }) })
  }
  assert.equal(s.stage, 'blocked')
})
test('non-doc changes cannot silently skip tests', (t) => {
  const { s, a, b } = fixture(t, 'none')
  record(s, 'plan', { ...plan, level: 'none' })
  record(s, 'build', build)
  check(s, a, b, adapter)
  assert.equal(s.stage, 'skeptic')
  assert.equal(metrics(s).checks, 0)
  record(s, 'skeptic', { accept: true, note: 'run tests' })
  check(s, a, b, adapter)
  assert.equal(s.stage, 'review')
  assert.equal(metrics(s).checks, 1)
})
test('reject unrelated reviews and tied votes require rework', (t) => {
  const { s } = ready(t)
  const votes = [true, false].map((accept, i) => ({ name: 'r' + i, why: 'scope', accept }))
  assert.throws(() => record(s, 'review', { candidate: 'another', note: 'ok', votes }))
  record(s, 'review', { candidate: s.candidate, note: 'split', votes })
  assert.equal(s.stage, 'build')
})
test('signed minority override, not a self-approval', (t) => {
  const keys = generateKeyPairSync('ed25519'),
    { publicKey, privateKey } = keys,
    { s, a, b } = pending(t, keys)
  assert.throws(() => challenge(s, 'approve', 'ok'))
  const sig = sign(null, challenge(s, 'override', 'tracked'), privateKey)
  assert.throws(() => decide(s, a, b, publicKey, 'override', 'changed', sig))
  decide(s, a, b, publicKey, 'override', 'tracked', sig)
  assert.equal(s.stage, 'approved')
})
test('stale work invalidates even a real signature', (t) => {
  const keys = generateKeyPairSync('ed25519'),
    { publicKey, privateKey } = keys,
    { s, a, b, file } = pending(t, keys)
  const sig = sign(null, challenge(s, 'reject', 'reason'), privateKey)
  appendFileSync(file, '\n')
  assert.throws(() => decide(s, a, b, publicKey, 'reject', 'reason', sig), /candidate changed/)
})
test('offline review escapes markup and retains dissent', (t) => {
  const html = render(pending(t).s)
  assert(!html.includes('<script>'))
  assert.match(html, /2 of 3/)
  assert.match(html, /v2 disagreed/)
})

const accept = { accept: true, note: 'Scope confirmed' }
const reject = { accept: false, note: 'Revise' }
const evaluation = { note: 'checked', fit: 'appropriate', gap: 'none', next: 'inspect' }
function vote(s, ...values) {
  record(s, 'review', {
    candidate: s.candidate,
    attempt: s.attempts,
    note: 'panel',
    votes: values.map((accept, i) => ({ accept, name: 'v' + i, why: 'behavior' })),
  })
}
function prepare(s, level = s.task.minimum) {
  record(s, 'plan', { ...plan, level })
  if (s.stage === 'skeptic') record(s, 'skeptic', accept)
  record(s, 'build', build)
}

test('full feature runs one shared immutable candidate through acceptance', (t) => {
  const { s, a, b } = fixture(t, 'full', { regression: false })
  prepare(s)
  let shared
  check(s, a, b, {
    ...adapter,
    test(x) {
      shared = x
      assert.throws(() => {
        x.all[0].done = true
      }, TypeError)
      return adapter.test(x)
    },
    acceptance(x) {
      assert.equal(shared, x)
      return adapter.acceptance(x)
    },
  })
  assert.equal(s.stage, 'review')
  assert.equal(metrics(s).builds, 1)
  assert.deepEqual(
    s.events.at(-1).evidence.map((e) => e.key),
    ['test', 'smoke', 'acceptance'],
  )
})
test('a failed feature acceptance cannot pass as regression evidence', (t) => {
  const { s, a, b } = fixture(t, 'full', { regression: false })
  prepare(s)
  check(s, a, b, { ...adapter, acceptance: () => ({ ok: false, detail: 'feature absent' }) })
  assert.equal(s.stage, 'build')
})
test('regression raises the floor and rejects an unrelated baseline failure', (t) => {
  const { a, b } = fixture(t)
  const baseFile = a + '/list.js'
  writeFileSync(
    baseFile,
    readFileSync(baseFile, 'utf8').replace('return items\n', 'return active ? [] : items\n'),
  )
  const s = start({ title: 'Active', intent: 'fix', minimum: 'none', regression: true }, a)
  prepare(s)
  assert.equal(s.level, 'full')
  check(s, a, b, adapter)
  const baseline = s.events.at(-1).evidence[2]
  assert.equal(baseline.observed, false)
  assert.equal(baseline.reproduced, false)
  assert.equal(baseline.pass, false)
  assert.equal(s.stage, 'build')
})
test('baseline failure alone is insufficient without explicit reproduction', (t) => {
  const { s, a, b } = fixture(t)
  prepare(s)
  check(s, a, b, { ...adapter, regression: (x) => ({ ok: adapter.regression(x).ok, detail: 'result only' }) })
  assert.equal(s.stage, 'build')
})
test('All must retain original order and title must match an explicit request', (t) => {
  const model = adapter.build({ 'list.js': readFileSync('example/todo/list.js', 'utf8') })
  assert(adapter.smoke(model, { expectedLabel: 'Today' }).ok)
  assert(!adapter.smoke({ ...model, all: model.all.toReversed() }).ok)
  assert(!adapter.smoke({ ...model, all: model.all.map((x) => ({ ...x, done: false })) }).ok)
  const { s, a, b } = fixture(t, 'light', { expectedLabel: 'Studio tasks' })
  prepare(s)
  check(s, a, b, adapter)
  assert.equal(s.stage, 'build')
  assert.equal(s.events.at(-1).evidence[1].pass, false)
})
test('accepted risk increase is pinned to the exact candidate', (t) => {
  const { s, a, b, file } = fixture(t, 'test-only')
  prepare(s)
  const higher = { ...adapter, minimum: () => 'full' }
  check(s, a, b, higher)
  assert.equal(s.stage, 'skeptic')
  assert.equal(metrics(s).builds, 0)
  record(s, 'skeptic', accept)
  assert.equal(s.stage, 'verify')
  appendFileSync(file, '\n')
  assert.throws(() => check(s, a, b, higher), /candidate changed/)
  assert.equal(metrics(s).checks, 0)
})
test('rejected risk increases require fresh skepticism and count toward the retry limit', (t) => {
  const { s, a, b, file } = fixture(t, 'none')
  record(s, 'plan', { ...plan, level: 'none' })
  for (let i = 0; i < 3; i++) {
    appendFileSync(file, '\n')
    record(s, 'build', build)
    check(s, a, b, adapter)
    assert.equal(s.stage, 'skeptic')
    record(s, 'skeptic', reject)
  }
  assert.equal(s.stage, 'blocked')
  assert.equal(metrics(s).builds, 0)
})
test('prior candidates cannot be resubmitted for new votes, even after an intervening revision', (t) => {
  const { s, a, b, file } = ready(t),
    old = readFileSync(file),
    first = s.candidate
  vote(s, true, false)
  appendFileSync(file, '\n')
  record(s, 'build', build)
  assert.equal(s.candidate, undefined)
  assert.equal(s.diff, undefined)
  check(s, a, b, adapter)
  assert.notEqual(s.candidate, first)
  assert.throws(() => vote(s, true), /roster/)
  vote(s, false, false)
  writeFileSync(file, old)
  record(s, 'build', build)
  check(s, a, b, adapter)
  assert.equal(s.stage, 'blocked')
  assert.match(s.events.at(-1).reason, /unchanged/)
  assert.equal(s.events.filter((e) => e.votes).length, 2)
  const gates = s.events.filter((e) => e.evidence)
  assert.notEqual(gates[0].diff, gates[1].diff)
  assert.equal(gates[0].diff, gates[2].diff)
})
test('explicit reviewer roster applies on first vote', (t) => {
  const { s, a } = ready(t, { reviewers: ['v1', 'v0'] })
  assert.throws(() => vote(s, true), /roster/)
  assert.throws(() => start({ ...s.task, reviewers: ['v0', 'V0'] }, a), /duplicate/)
  vote(s, true, true)
  assert.equal(s.stage, 'eval')
})
test('reviewer fingerprint is required and a different valid key cannot sign', (t) => {
  assert.throws(() => challenge(pending(t).s, 'reject', 'reason'), /reviewerKey/)
  const keys = generateKeyPairSync('ed25519'),
    other = generateKeyPairSync('ed25519')
  const { s, a, b } = pending(t, keys)
  const pem = keys.publicKey.export({ format: 'pem', type: 'spki' })
  assert.equal(fingerprint(pem), s.task.reviewerKey)
  const msg = challenge(s, 'reject', 'reason')
  assert.throws(
    () => decide(s, a, b, other.publicKey, 'reject', 'reason', sign(null, msg, other.privateKey)),
    /untrusted/,
  )
  decide(s, a, b, pem, 'reject', 'reason', sign(null, msg, keys.privateKey))
  assert.equal(s.stage, 'rejected')
})
test('explicit none answer uses unchanged work, records no probes and binds its text', (t) => {
  const { a, b, file } = fixture(t)
  writeFileSync(file, readFileSync(a + '/list.js'))
  const keys = generateKeyPairSync('ed25519')
  const task = {
    title: 'Question',
    intent: 'explain',
    minimum: 'none',
    allowAnswer: true,
    reviewerKey: fingerprint(keys.publicKey),
  }
  assert.throws(() => start({ ...task, minimum: 'light' }, a), /answer requires/)
  const other = start({ ...task, allowAnswer: false }, a)
  prepare(other)
  check(other, a, b, adapter)
  assert.equal(other.stage, 'build')
  const s = start(task, a),
    note = 'Active contains all tasks'
  record(s, 'plan', { ...plan, level: 'none' })
  record(s, 'build', { note })
  check(s, a, b, {})
  assert.equal(s.events.at(-1).answer, true)
  assert.equal(metrics(s).checks, 0)
  vote(s, true)
  record(s, 'eval', evaluation)
  assert.equal(JSON.parse(challenge(s, 'approve', 'read')).answer, note)
})
test('infrastructure failure is terminal and distinct from assertion failure', (t) => {
  const { s, a, b } = fixture(t)
  prepare(s)
  const broken = {
    ...adapter,
    build() {
      throw Error('adapter crashed')
    },
  }
  check(s, a, b, broken)
  assert.equal(s.events.at(-1).error, 'adapter crashed')
  assert.equal(s.stage, 'blocked')
  assert.equal(s.events.at(-1).infrastructure, true)
  assert.equal(s.events.at(-1).pass, undefined)
  assert.throws(() => fail(s, 'again'), /terminal/)
  appendFileSync(a + '/list.js', '\n')
  assert.throws(() => assertPinned(s, a, b), /base changed/)
})

test('answer feedback cannot be replayed for a new response to the same question', (t) => {
  const { a, b, file } = fixture(t)
  writeFileSync(file, readFileSync(a + '/list.js'))
  const s = start({ title: 'Question', intent: 'explain', minimum: 'none', allowAnswer: true }, a)
  record(s, 'plan', { ...plan, level: 'none' })
  record(s, 'build', { note: 'First' })
  check(s, a, b, {})
  vote(s, false)
  record(s, 'build', { note: 'Second' })
  check(s, a, b, {})
  assert.throws(
    () =>
      record(s, 'review', {
        note: 'review',
        candidate: s.candidate,
        attempt: 1,
        votes: [{ name: 'v0', accept: true, why: 'first' }],
      }),
    /answer attempt/,
  )
  vote(s, true)
  assert.equal(s.stage, 'eval')
})
test('late infrastructure failure retains successful probes', (t) => {
  const { s, a, b } = fixture(t)
  prepare(s)
  check(s, a, b, {
    ...adapter,
    smoke() {
      throw Error('interrupted')
    },
  })
  assert.equal(s.stage, 'blocked')
  assert.equal(metrics(s).checks, 1)
  assert.equal(metrics(s).builds, 1)
  assert.equal(s.events.at(-1).error, 'interrupted')
})
test('example bounds calls into candidate functions', () => {
  assert.throws(
    () =>
      adapter.build({
        'list.js':
          "const label='Today';function remaining(){while(true){}};function visible(items){return items}",
      }),
    /timed out/,
  )
})
