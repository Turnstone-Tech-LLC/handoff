import test from 'node:test'
import assert from 'node:assert/strict'
import { efficiency, trends } from '../src/efficiency.mjs'

const call = (role, ms, name = role) => ({ role, name, ms, ok: true, input: 10, cached: 4, output: 2 })
const run = { stage: 'human', plans: 1, attempts: 1, events: [{ stage: 'build' }] }
const codes = (s) => efficiency(s).findings.map((f) => f.code)

test('attribute measured work to each reviewer without treating agreement as proof of value', () => {
  const state = {
    ...run,
    stage: 'approved',
    calls: [call('build', 10), call('review', 12, 'A'), call('review', 8, 'B'), call('review', 10, 'C')],
    events: [
      { stage: 'plan', source: 'controller' },
      ...run.events,
      {
        stage: 'review',
        votes: [
          { name: 'A', accept: true },
          { name: 'B', accept: true },
          { name: 'C', accept: false },
        ],
      },
      { stage: 'eval', source: 'controller', fit: 'unknown' },
      { stage: 'human', action: 'override' },
    ],
  }
  const e = efficiency(state)
  assert.deepEqual([e.calls, e.ms, e.input, e.cached, e.output], [4, 40, 40, 16, 8])
  assert.equal(e.overheadPct, 75)
  assert.deepEqual(
    e.roles.map((r) => r.name),
    ['build', 'A', 'B', 'C'],
  )
  assert.match(e.roles.at(-1).contribution, /1 of 1/)
  assert.deepEqual(codes(state), ['dissent', 'override', 'overhead'])
})

test('manual, mixed, zero and partially metered calls stay distinguishable', () => {
  const manual = efficiency(run)
  assert.equal(manual.calls, null)
  assert.equal(manual.roles[0].ms, null)
  const mixed = efficiency({ ...run, calls: [call('eval', 10)] })
  assert.equal(mixed.ms, null)
  assert.equal(mixed.overheadPct, null)
  const zero = efficiency({ ...run, calls: [{ ...call('build', 0), input: 0, cached: 0, output: null }] })
  assert.equal(zero.overheadPct, null)
  assert.deepEqual([zero.ms, zero.input, zero.output, zero.cached], [0, 0, null, 0])
  assert.deepEqual(codes({ ...run, calls: [call('build', 4)] }), [])
})

test('interrupted panels preserve failed calls without inventing votes or missing checks', () => {
  const state = {
    ...run,
    stage: 'blocked',
    level: 'test-only',
    calls: [call('build', 20), call('review', 1, 'A'), { ...call('review', 2, 'B'), ok: false, input: null }],
    events: [
      ...run.events,
      { stage: 'verify', attempt: 1, pass: true, evidence: [{ key: 'test' }] },
      { stage: 'review', infrastructure: true },
    ],
  }
  const e = efficiency(state)
  assert.deepEqual([e.calls, e.ms, e.input, e.output, e.failed], [3, 23, null, 6, 1])
  assert.equal(e.roles.at(-1).failed, 1)
  assert.deepEqual(codes(state), ['infrastructure', 'usage'])
})

test('separate rework from unchanged submissions, repeated baselines and missing evidence', () => {
  const gate = {
    stage: 'verify',
    pass: false,
    builds: 2,
    level: 'full',
    evidence: [
      { key: 'regression', source: 'original', expected: false },
      { key: 'regression', source: 'candidate', expected: true },
    ],
  }
  const state = {
    ...run,
    attempts: 3,
    stage: 'blocked',
    level: 'full',
    base: 'original',
    routing: [{ action: 'adjust' }],
    calls: [call('build', 4), call('build', 2), call('build', 1)],
    events: [
      { stage: 'build' },
      { ...gate, attempt: 1 },
      { stage: 'build' },
      { ...gate, attempt: 2 },
      { stage: 'build' },
      { stage: 'verify', attempt: 3, pass: false, reason: 'Candidate unchanged', builds: 0, evidence: [] },
    ],
  }
  assert.deepEqual(codes(state), ['missing', 'adjustment', 'unchanged', 'retry', 'baseline'])
  assert.equal(efficiency(state).roles[0].calls, 3)
})

test('adjustment reports recommended, selected and measured calls alongside the current stage', () => {
  const state = {
    ...run,
    stage: 'approved',
    routing: [{ action: 'adjust' }],
    recommendation: { calls: 4 },
    selection: { calls: 2 },
    calls: [call('build', 4)],
  }
  const finding = efficiency(state).findings.find((f) => f.code === 'adjustment')
  assert.deepEqual(finding, {
    code: 'adjustment',
    observation:
      'The operator adjusted the proposed route. Recommended calls: 4. Selected calls: 2. ' +
      'Measured calls: 1. Current stage: approved.',
    experiment: 'Compare the original and adjusted routes on matched tasks with the same mandatory checks.',
  })
  assert.ok(!codes({ ...state, routing: [] }).includes('adjustment'))
})

test('adjustment preserves zero estimates and reports missing or partial counts as unknown', () => {
  const state = {
    ...run,
    stage: 'blocked',
    routing: [{ action: 'adjust' }],
    selection: { calls: 0 },
    calls: [call('eval', 4)],
  }
  const observation = (s) => efficiency(s).findings.find((f) => f.code === 'adjustment').observation
  assert.match(
    observation(state),
    /Recommended calls: unknown\. Selected calls: 0\. Measured calls: unknown\. Current stage: blocked\./,
  )
  assert.match(
    observation({ ...state, recommendation: { calls: 0 }, selection: { calls: null }, calls: undefined }),
    /Recommended calls: 0\. Selected calls: unknown\. Measured calls: unknown\. Current stage: blocked\./,
  )
})

test('aggregate each signal once per run, including blocked runs, without changing policy', () => {
  const analysis = efficiency(run)
  const rows = [
    { run: 'a', stage: 'human', efficiency: analysis },
    {
      run: 'b',
      stage: 'blocked',
      efficiency: { ...analysis, findings: [...analysis.findings, ...analysis.findings] },
    },
    { run: 'legacy', stage: 'blocked' },
  ]
  const before = structuredClone(rows)
  const t = trends(rows)
  assert.deepEqual([t.runs, t.blocked, t.analyzed], [3, 2, 2])
  assert.equal(t.experiments[0].runs, 2)
  assert.match(t.experiments[0].experiment, /timing/)
  assert.deepEqual(rows, before)
  assert.deepEqual(trends([]).experiments, [])
  assert.throws(() => trends([...rows, rows[0]]), /unique/)
  assert.throws(() => trends([{ run: 'a', stage: 'build' }]), /unfinished/)
})
