import test from 'node:test'
import assert from 'node:assert/strict'
import { render } from '../src/report.mjs'

function report(events, stage = 'human', images = []) {
  const s = {
    task: { title: '<script>', intent: 'Keep active items', minimum: 'none' },
    base: 'base',
    plans: 1,
    attempts: 1,
    stage,
    started: 0,
    events: events.map((e) => ({ ms: 1, at: 1, ...e })),
  }
  const html = render(s, images)
  assert(!html.includes('<script>'))
  return html.split('<section id="history">')
}

const build = {
  stage: 'build',
  note: 'Change display',
  focus: 'Keyboard?',
  cause: 'Missing filter',
  tokens: null,
}
const gate = {
  stage: 'verify',
  candidate: 'work',
  diff: '+ <script>',
  level: 'full',
  pass: true,
  builds: 2,
  evidence: ['base', 'work'].map((source, i) => ({
    key: 'regression',
    source,
    expected: !!i,
    observed: !!i,
    pass: true,
    detail: 'list <script>',
    view: { title: 'Tasks', items: [{ title: '<script>' }] },
  })),
}

test('Surfaces coverage, dissent and the next check without implying approval', () => {
  const votes = [true, true, false].map((accept, i) => ({ name: 'v' + i, accept, why: 'Focus <script>' }))
  const [main, history] = report([
    build,
    gate,
    { stage: 'review', votes },
    { stage: 'eval', gap: 'Tab order', fit: 'too-light', next: 'Try Tab' },
  ])
  assert.match(main, /2 checks met expectations · Bug reproduced on the original/)
  assert.match(main, /Human decision.*Handoff only/s)
  assert.match(main, /Tab order.*2 of 3.*v2 disagreed.*Focus &lt;script&gt;.*Try Tab.*What changed/s)
  assert.match(main, /Bug reproduced.*Expected fail, observed fail/s)
  assert.match(main, /Reconstructed from check data/)
  assert.match(history, /Tokens: unknown/)
  for (const [, id] of history.matchAll(/href="#(step\d+)"/g)) assert(history.includes('id="' + id + '"'))
})

test('Previous dissent and diff are confined to history when the next build starts', () => {
  const [main, history] = report(
    [
      build,
      gate,
      { stage: 'review', votes: [{ accept: false, why: 'stale vote' }] },
      { ...build, note: 'Replacement' },
    ],
    'verify',
  )
  assert.doesNotMatch(main, /stale vote|Code changes|Bug reproduced/)
  assert.match(main, /Replacement/)
  assert.match(history, /stale vote/)
  assert.match(history, /\+ &lt;script&gt;/)
})

test('An unrelated failure on base cannot be presented as a reproduction', () => {
  const [main] = report(
    [build, { ...gate, pass: false, evidence: [{ ...gate.evidence[0], pass: false, reproduced: false }] }],
    'build',
  )
  assert.match(main, /Verification failed/)
  assert.match(main, /Bug not reproduced/)
})

test('An infrastructure failure blocks the run even at human review', () => {
  const [main] = report([build, gate, { stage: 'human', error: 'Changed <script>' }], 'blocked')
  assert.match(main, /Blocked.*Changed &lt;script&gt;/s)
  assert.doesNotMatch(main, /Awaiting human review|Signed approve/)
})

test('Supplemental captures map to source even when evidence is reordered', () => {
  const [main] = report([build, { ...gate, evidence: gate.evidence.toReversed() }], 'review', [
    'AAAA',
    'BBBB',
  ])
  assert.match(main, /After.*base64,BBBB.*Before.*base64,AAAA/s)
  assert.match(main, /supplemental, outside signed record/)
  assert.doesNotMatch(main, /Reconstructed/)
})

test('Answer-only handoff shows the response and omits code changes', () => {
  const [main] = report([
    build,
    { stage: 'verify', answer: true, pass: true, level: 'none', candidate: 'base', diff: '' },
  ])
  assert.match(main, /No checks required.*Proposed answer.*Change display/s)
  assert.doesNotMatch(main, /Code changes/)
})

test('a long focus note does not displace the decision or overwrite earlier dissent', () => {
  const focus = 'Inspect the complete interaction from start to finish. '.repeat(8)
  const events = [
    { stage: 'review', attempt: 1, votes: [{ name: 'Scope', accept: false, why: 'Too broad' }] },
    { ...build, focus },
    gate,
    { stage: 'review', attempt: 2, votes: [{ name: 'Scope', accept: true, why: 'Fixed' }] },
    { stage: 'eval', fit: 'too-light', gap: 'No keyboard test', next: 'Check focus' },
  ]
  const html = render({
    task: { title: 'Review' },
    base: 'base',
    plans: 1,
    attempts: 2,
    stage: 'human',
    started: 0,
    events,
  })
  assert.match(html, /Decision needed.*Request another check.*Coverage gap.*Review notes/s)
  assert(!html.includes('<h2>' + focus))
  assert.match(html, /Attempt 1 · Scope objected.*Too broad/s)
  assert(!html.split('<section id="history">')[0].includes('Too broad'))
})
