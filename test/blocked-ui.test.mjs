import test from 'node:test'
import assert from 'node:assert/strict'
import { render } from '../src/report.mjs'

const build = { stage: 'build', note: 'Renamed the title' }
const check = { key: 'test', expected: true, observed: true, pass: true, detail: 'OK' }

function blocked(events) {
  const html = render({
    task: { title: 'Rename Today to Studio tasks.', minimum: 'light' },
    stage: 'blocked',
    plans: 1,
    attempts: events.filter((e) => e.stage === 'build').length,
    started: 0,
    events,
  })
  const main = html.split('<section id="history">')[0]
  assert.match(main, /<\/h1>\s*<aside class="blocked".*cannot be approved.*<b>Next<\/b>/s)
  assert.doesNotMatch(main, /Decision needed|class="passed"|Signed approve/)
  return main
}

test('a planner error stops before implementation and preserves the diagnostic', () => {
  const main = blocked([{ stage: 'plan', infrastructure: true, error: 'missing text' }])
  assert.match(
    main,
    /Stopped before implementation.*No candidate or workflow checks recorded.*missing text.*Correct the plan/s,
  )
  assert.doesNotMatch(main, /What changed|Verification failed/)
})

test('an empty submission cannot substantiate a change claim', () => {
  for (const issue of [{ error: 'empty change' }, { pass: false, reason: 'No change submitted.' }]) {
    const main = blocked([build, { stage: 'verify', ...issue }])
    assert.match(main, /No change submitted.*Implementation notes/s)
    assert.doesNotMatch(main, /What changed|<b>Change<\/b>/)
  }
})

test('a passing partial result cannot hide an interrupted check', () => {
  const main = blocked([build, { stage: 'verify', error: '<timeout>', evidence: [check] }])
  assert.match(
    main,
    /Verification incomplete.*partial results.*&lt;timeout&gt;.*<details open>.*interrupted.*1 of 1/s,
  )
  assert.doesNotMatch(main, /<timeout>|Checks met expectations/)
})

test('passing checks do not resolve a reviewer objection', () => {
  const main = blocked([
    build,
    { stage: 'verify', pass: true, evidence: [check] },
    { stage: 'review', votes: [{ name: 'Scope', accept: false, why: 'Wrong label' }] },
  ])
  assert.match(
    main,
    /Review blocked.*Checks met expectations.*majority.*Address the objections.*Wrong label.*What changed/s,
  )
  assert.doesNotMatch(main, /Verification failed|Stopped before implementation/)
})

test('a closed escalation never promises pending checks', () => {
  const main = blocked([
    build,
    { stage: 'verify', raised: true, level: 'full', evidence: [] },
    { stage: 'skeptic', accept: false, note: 'Scope changed' },
  ])
  assert.match(main, /Checks did not run/)
  assert.doesNotMatch(main, /Checks pending/)
})
