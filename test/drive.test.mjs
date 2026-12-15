import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, cpSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { start } from '../src/controller.mjs'
import { digest } from '../src/session.mjs'
import { drive } from '../src/drive.mjs'

const adapter = 'example/adapter.mjs'
function fixture(t) {
  const dir = mkdtempSync(tmpdir() + '/handoff-')
  t.after(() => rmSync(dir, { recursive: true }))
  for (const folder of ['base', 'work']) cpSync('example/todo', dir + '/' + folder, { recursive: true })
  const task = {
    title: 'Guide',
    intent: 'Explain',
    minimum: 'none',
    allowAnswer: true,
    reviewers: ['One', 'Two'],
  }
  const state = start(task, dir + '/base')
  state.adapter = digest(adapter)
  return { dir, state }
}
const plan = { criteria: 'Explain current behavior', level: 'none', note: 'read only' }

test('driver collects separate reviews, targets rework and stops before a decision', async (t) => {
  const { dir, state } = fixture(t)
  const calls = []
  await drive(state, dir, adapter, async (c) => {
    calls.push(c.role)
    if (c.role === 'plan') return plan
    if (c.role === 'build') {
      if (state.attempts) assert.equal(c.feedback.votes[0].why, 'missing detail')
      return { note: state.attempts ? 'Active shows every task.' : 'Active' }
    }
    if (c.role === 'review') {
      assert.equal(c.feedback, undefined)
      assert.equal(c.history, undefined)
      assert(c.answer)
      return c.name === 'One' && state.attempts === 1
        ? { accept: false, why: 'missing detail' }
        : { accept: true, why: 'correct' }
    }
    if (c.role === 'eval')
      return { fit: 'appropriate', note: 'Answered', gap: 'No browser', next: 'Check docs' }
    throw Error('unexpected role')
  })
  assert.deepEqual(calls, ['plan', 'build', 'review', 'review', 'build', 'review', 'review', 'eval'])
  assert.equal(state.stage, 'human')
  const evaluation = JSON.parse(readFileSync(dir + '/eval.json'))
  assert.equal(evaluation.dissent.length, 1)
  assert.equal(evaluation.retries, 1)
  assert.equal(evaluation.builds, 0)
})

test('changed adapter stops before verification and produces failure assessment', async (t) => {
  const { dir, state } = fixture(t)
  state.adapter = 'stale'
  await drive(state, dir, adapter, (c) =>
    c.role === 'plan' ? plan : { note: 'Active currently shows all.' },
  )
  assert.equal(state.stage, 'blocked')
  assert.match(JSON.parse(readFileSync(dir + '/eval.json')).assessment.gap, /adapter changed/)
  assert.match(readFileSync(dir + '/review.html', 'utf8'), /adapter changed/)
})

test('manual CLI recovers projections and rejects duplicate initialization', (t) => {
  const { dir, state } = fixture(t)
  const file = dir + '/task.json'
  writeFileSync(file, JSON.stringify(state.task))
  const cli = (cmd, ...args) =>
    execFileSync(process.execPath, ['src/cli.mjs', cmd, dir, ...args], { stdio: 'pipe' })
  cli('init', file, adapter)
  assert.throws(() => cli('init', file, adapter))
  writeFileSync(dir + '/review.html', '')
  cli('refresh')
  assert.match(readFileSync(dir + '/review.html', 'utf8'), /Guide/)
})

test('bad role output and read-only writes block instead of continuing', async (t) => {
  for (const mutate of [false, true]) {
    const { dir, state } = fixture(t)
    await drive(state, dir, adapter, (c, work) => {
      if (mutate) writeFileSync(work + '/README.md', 'changed')
      return mutate ? plan : { human: true }
    })
    assert.equal(state.stage, 'blocked')
    assert.equal(state.events[0].infrastructure, true)
  }
})

test('structured transport requires text criteria and typed reviewer votes', async () => {
  const { responseSchema } = await import('../benchmark/agent.mjs')
  assert.equal(responseSchema('plan').properties.criteria.type, 'string')
  assert.deepEqual(responseSchema('review').required, ['why', 'accept'])
  assert.equal(responseSchema('review').properties.accept.type, 'boolean')
  assert.equal(responseSchema('review').additionalProperties, false)
})
