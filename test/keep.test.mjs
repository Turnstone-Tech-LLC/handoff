import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start, record, check, challenge } from '../src/controller.mjs'
import { drive } from '../src/drive.mjs'
import { digest } from '../src/session.mjs'
import { render } from '../src/report.mjs'
import { responseSchema } from '../benchmark/agent.mjs'
import * as adapter from '../example/adapter.mjs'

const why = 'The comparison already states the rule. Shorter forms change how missing values count.'
const submission = { note: why, cause: 'Already clear', focus: 'Missing values' }

function fixture(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'keep-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const base = join(dir, 'base')
  const work = join(dir, 'work')
  for (const path of [base, work]) cpSync('example/todo', path, { recursive: true })
  const s = start(
    {
      title: 'Simplify the count',
      intent: 'Simplify how we count remaining tasks.',
      minimum: 'test-only',
      mode: 'adaptive',
      kind: 'refactor',
      allowKeep: true,
      ...options,
    },
    base,
  )
  const build = (data) => {
    record(s, 'build', { ...submission, ...data })
    check(s, base, work, adapter)
  }
  const vote = (accept, attempt = s.attempts) =>
    record(s, 'review', {
      note: 'Compared the options',
      candidate: s.candidate,
      attempt,
      votes: [{ name: 'Reviewer', accept, why: 'Checked the alternatives' }],
    })
  return { s, dir, work, build, vote }
}

for (const mode of ['adaptive', 'dynamic']) {
  test(mode + ' keep recommendation reaches a person only through review', (t) => {
    const { s, build, vote } = fixture(t, { mode })
    build({ keep: true })
    assert.equal(s.stage, 'review')
    const gate = s.events.at(-1)
    assert.deepEqual([gate.keep, gate.pass, gate.builds, gate.evidence], [true, true, 0, []])
    assert.equal(gate.response, why)
    assert.equal(gate.route, mode === 'dynamic' ? 'review' : undefined)
    vote(true)
    assert.equal(s.stage, 'human')
    const page = render(s)
    assert.match(page, /Recommendation · leave the code as it is/)
    assert.match(page, /Should the code stay as it is\?/)
    assert.match(page, /No files changed, so no checks ran\./)
    assert.doesNotMatch(page, /Proposed answer|What changed/)
  })
}

test('a rejected keep needs a new argument or an edit', (t) => {
  const { s, build, vote } = fixture(t)
  build({ keep: true })
  vote(false)
  assert.equal(s.stage, 'build')
  build({ keep: true })
  assert.match(s.events.at(-1).reason, /unchanged from a prior attempt/)
  build({ keep: true, note: 'A reducer is longer and harder to read.' })
  assert.equal(s.stage, 'review')
  assert.throws(() => vote(true, 1), /attempt changed/)
  vote(true)
  assert.equal(s.stage, 'eval')
})

test('an empty edit still fails and a keep cannot hide an edit', (t) => {
  const { s, work, build } = fixture(t)
  build({})
  assert.equal(s.stage, 'build')
  assert.match(s.events.at(-1).reason, /^No change submitted.*Set keep to true/)
  writeFileSync(join(work, 'README.md'), 'Edited')
  build({ keep: true })
  assert.equal(s.stage, 'build')
  assert.match(s.events.at(-1).reason, /must leave every file unchanged/)
})

test('keep is an operator option for refactors', (t) => {
  assert.throws(() => fixture(t, { kind: 'feature' }), /keep requires refactor/)
  assert.throws(() => fixture(t, { kind: undefined, mode: undefined }), /keep requires refactor/)
  assert.throws(() => fixture(t, { allowKeep: 'yes' }))
  const { build } = fixture(t, { allowKeep: false })
  assert.throws(() => build({ keep: true }), /keep not allowed/)
  assert.ok(!('keep' in responseSchema('build').properties))
  const schema = responseSchema('build', { allowKeep: true })
  assert.ok(schema.required.includes('keep'))
})

test('signed decisions bind the keep recommendation', (t) => {
  const { s, build, vote } = fixture(t, { reviewerKey: 'a'.repeat(64) })
  build({ keep: true })
  vote(true)
  assert.equal(JSON.parse(challenge(s, 'approve', 'Agreed')).answer, why)
})

test('the driver offers keep to the implementer and shows it to the reviewer', async (t) => {
  const { s, dir } = fixture(t)
  const file = 'example/adapter.mjs'
  s.adapter = digest(file)
  const seen = []
  await drive(s, dir, file, (context) => {
    seen.push(context)
    return context.role === 'build' ? { ...submission, keep: true } : { accept: true, why: 'Agreed' }
  })
  assert.equal(s.stage, 'human')
  assert.deepEqual(seen.map((c) => c.role), ['build', 'review'])
  assert.match(seen[0].format, /keep \(boolean/)
  assert.equal(seen[1].keep, true)
  assert.equal(seen[1].answer, why)
})
