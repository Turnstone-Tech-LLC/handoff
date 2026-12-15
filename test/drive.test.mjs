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

test('preset explanation uses only an implementer and an independent reviewer', async (t) => {
  const { dir } = fixture(t)
  const state = start(
    {
      title: 'Guide',
      intent: 'Explain',
      presetCriteria: 'Explain the filters',
      minimum: 'none',
      allowAnswer: true,
    },
    dir + '/base',
  )
  state.adapter = digest(adapter)
  const calls = []
  await drive(state, dir, adapter, (c) => {
    calls.push(c.role)
    assert.equal(c.criteria, 'Explain the filters')
    return c.role === 'build'
      ? { note: 'Both views show all tasks.' }
      : { accept: true, why: 'Matches the fixture' }
  })
  assert.deepEqual(calls, ['build', 'review'])
  assert.equal(state.stage, 'human')
  assert.equal(state.events[0].source, 'intake')
  assert.equal(state.events.at(-1).source, 'controller')
  assert.equal(state.events.at(-1).fit, 'unknown')
  assert.equal(state.events.at(-1).action, undefined)
})
test('preset cannot bypass higher risk, retries, or dissent', async (t) => {
  const task = {
    title: 'Guide',
    intent: 'Explain',
    presetCriteria: 'Current behavior',
    minimum: 'none',
    allowAnswer: true,
  }
  for (const mode of ['risk', 'retry', 'dissent']) {
    const { dir } = fixture(t)
    assert.throws(() => start({ ...task, minimum: 'light' }, dir + '/base'), /low risk/)
    const state = start({ ...task, reviewers: mode === 'dissent' ? ['A', 'B', 'C'] : ['A'] }, dir + '/base')
    state.adapter = digest(adapter)
    const roles = []
    await drive(state, dir, adapter, (c, work) => {
      roles.push(c.role)
      if (c.role === 'build') {
        if (mode === 'risk') writeFileSync(work + '/list.js', readFileSync(work + '/list.js', 'utf8') + '\n')
        return { note: 'Answer ' + state.attempts }
      }
      if (c.role === 'skeptic') return { accept: true, note: 'Check scope' }
      if (c.role === 'review')
        return { accept: c.name !== 'C' && !(mode === 'retry' && state.attempts === 1), why: 'Evidence' }
      if (c.role === 'eval') return { fit: 'unknown', gap: 'Keyboard', note: 'Follow up', next: 'Check' }
      throw Error('unexpected role')
    })
    assert.equal(state.stage, 'human')
    assert(roles.includes('eval'))
    if (mode === 'risk') assert(roles.includes('skeptic'))
  }
})

test('replanning preserves the original requirements and forces a full evaluation', async (t) => {
  const { dir } = fixture(t)
  const state = start(
    { title: 'Count', intent: 'Simplify', minimum: 'test-only', presetCriteria: 'Preserve the counter.' },
    dir + '/base',
  )
  state.adapter = digest(adapter)
  const calls = []
  await drive(state, dir, adapter, (c, work) => {
    calls.push(c.role)
    if (c.role === 'plan') {
      assert.equal(c.intakeCriteria, 'Preserve the counter.')
      return { note: 'More cases', criteria: 'Check empty input.', level: 'test-only' }
    }
    if (c.role === 'skeptic') return { accept: state.plans > 1, note: 'Add empty case.' }
    assert.match(c.criteria, /Preserve the counter.*Check empty input/s)
    if (c.role === 'build') {
      writeFileSync(
        work + '/list.js',
        readFileSync(work + '/list.js', 'utf8').replace('item.done === false', '!item.done'),
      )
      return { note: 'Simplify', cause: 'Boolean flag', focus: 'Contract' }
    }
    if (c.role === 'review') return { accept: true, why: 'Verified' }
    if (c.role === 'eval') return { fit: 'unknown', gap: 'Scope', note: 'Replanned', next: 'Review' }
  })
  assert.deepEqual(calls, ['skeptic', 'plan', 'skeptic', 'build', 'review', 'eval'])
  assert.equal(state.stage, 'human')
})

test('a stored task field alone cannot opt an older run into a shorter evaluation', async (t) => {
  const { dir, state } = fixture(t)
  state.task = { ...state.task, presetCriteria: 'Unrelated legacy text' }
  let evaluated = false
  await drive(state, dir, adapter, (c) => {
    if (c.role === 'plan') return plan
    if (c.role === 'build') return { note: 'All tasks.' }
    if (c.role === 'review') return { accept: true, why: 'Matches' }
    evaluated = true
    return { fit: 'unknown', gap: 'Legacy', note: 'Full path', next: 'Review' }
  })
  assert(evaluated)
  assert.equal(state.stage, 'human')
})

test('preset refactor keeps the skeptic and runs the verification floor', async (t) => {
  const { dir } = fixture(t)
  const state = start(
    { title: 'Count', intent: 'Simplify', minimum: 'test-only', presetCriteria: 'Count unfinished tasks.' },
    dir + '/base',
  )
  state.adapter = digest(adapter)
  const roles = []
  await drive(state, dir, adapter, (c, work) => {
    roles.push(c.role)
    if (c.role === 'skeptic') return { accept: true, note: 'Scope checked' }
    if (c.role === 'build') {
      writeFileSync(
        work + '/list.js',
        readFileSync(work + '/list.js', 'utf8').replace('item.done === false', '!item.done'),
      )
      return { note: 'Simplified', cause: 'Boolean', focus: 'Input' }
    }
    if (c.role === 'review') {
      assert.equal(c.evidence.length, 1)
      assert.equal(c.evidence[0].pass, true)
      return { accept: true, why: 'Count holds' }
    }
    throw Error('unexpected role')
  })
  assert.deepEqual(roles, ['skeptic', 'build', 'review'])
  assert.equal(state.stage, 'human')
  assert.equal(state.events.at(-1).source, 'controller')
})
