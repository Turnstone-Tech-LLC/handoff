import test from 'node:test'
import assert from 'node:assert/strict'
import { recommend } from '../src/policy.mjs'
import { render } from '../src/report.mjs'

const task = {
  title: 'Explain filters',
  intent: 'Describe the current filter behavior.',
  mode: 'guided',
  kind: 'explain',
  minimum: 'none',
  allowAnswer: true,
  models: { low: 'small<local>' },
}
const recommendation = recommend(task)
const pending = {
  task,
  recommendation,
  stage: 'intake',
  started: 0,
  events: [],
  plans: 0,
  attempts: 0,
  routing: [{ action: 'discuss', by: 'operator', reason: 'Include <Active>?' }],
}
const answer = {
  ...pending,
  stage: 'human',
  routing: [{ action: 'accept', by: 'operator', reason: 'Explanation only' }],
  selection: recommendation,
  plans: 1,
  attempts: 1,
  events: [
    { stage: 'plan', source: 'controller', tokens: 0 },
    { stage: 'build', note: 'Active includes completed tasks.', tokens: null },
    { stage: 'verify', answer: true, level: 'none', pass: true, builds: 0, evidence: [] },
    { stage: 'eval', source: 'controller', fit: 'unknown' },
  ],
}

test('a pending routing discussion shows the estimate and choices before work begins', () => {
  const html = render(pending)
  assert.match(html, /Awaiting a routing decision.*low effort.*none verification.*1 call.*0 builds/s)
  assert.match(html, /Implementer.*small&lt;local&gt;.*Why.*Include &lt;Active&gt;\?/s)
  assert.match(html, /Accept.*adjust.*discuss.*stop.*choose RUN/s)
  assert.doesNotMatch(html, /Human decision|No checks recorded|Execution cost|<Active>|<local>/)
})

test('a manual answer preserves missing usage and flags the absence of independent review', () => {
  const html = render(answer)
  assert.match(html, /Does the answer address the request.*No independent reviewer.*Proposed answer/s)
  assert.match(html, /plan \(controller\).*eval \(controller\)/s)
  assert.match(html, /Selected.*1 call planned.*Execution cost.*Call totals unknown.*unknown input/s)
  assert.doesNotMatch(html, /0 calls|0 input|0 output|Call log|Signed approve/)
})

test('routing changes, failed calls and completed contributions remain distinct', () => {
  const selection = recommend(task, { effort: 'high', review: true })
  const call = {
    role: 'build',
    name: 'build',
    effort: 'high',
    model: 'wide<script>',
    ms: 100,
    input: 11,
    cached: 3,
    output: 2,
    ok: true,
  }
  const html = render({
    ...answer,
    selection,
    stage: 'blocked',
    routing: [...pending.routing, { action: 'adjust', by: 'operator', reason: 'Check <scope>.' }],
    events: [...answer.events.slice(0, -1), { stage: 'review', error: 'Interrupted', infrastructure: true }],
    calls: [call, { ...call, role: 'review', name: 'Reader', ok: false, output: null }],
  })
  assert.match(
    html,
    /Adjusted.*high effort.*2 calls planned.*low effort.*Check &lt;scope&gt;.*Selected first pass.*Implementer → Reviewer/s,
  )
  assert.match(html, /Execution cost.*2 calls.*0.200 s.*22 input.*unknown output.*6 cached/s)
  assert.match(html, /Submissions.*Reviewer · Reader.*1 failed.*No completed record/s)
  assert.match(html, /Call log.*wide&lt;script&gt;.*What to try next.*Experiment/s)
  assert.doesNotMatch(html, /<script>|<scope>/)
})

test('stopping at intake keeps the reason visible without inviting a second choice', () => {
  const html = render({
    ...pending,
    stage: 'blocked',
    routing: [{ action: 'stop', by: 'operator', reason: 'Scope withdrawn' }],
    events: [{ stage: 'intake', reason: 'Scope withdrawn' }],
  })
  assert.match(html, /Stopped before dispatch.*Scope withdrawn.*Recommended first pass/s)
  assert.doesNotMatch(html, /choose RUN|Execution cost|Human decision/)
})

test('extra attempts and controller steps are visible without counting them as additional roles', () => {
  const call = { role: 'build', ok: true, input: 12, output: 2, ms: 400 }
  const html = render({
    ...answer,
    stage: 'verify',
    attempts: 2,
    events: [
      answer.events[0],
      { stage: 'build', note: 'Draft', attempt: 1 },
      { stage: 'verify', attempt: 1, pass: false, evidence: [], builds: 0 },
      { ...answer.events[1], attempt: 2 },
    ],
    calls: [
      { ...call, attempt: 1 },
      { ...call, attempt: 2 },
    ],
  })
  assert.match(html, /2 attempts.*1 retry.*plan \(controller\)/s)
  assert.match(html, /1 call planned.*Execution cost.*2 calls.*24 input.*4 output.*Call log.*attempt 2/s)
  assert.match(html, /What to try next.*Additional plan or implementation attempts/s)
})
