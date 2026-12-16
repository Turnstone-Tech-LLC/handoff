import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assign, prepare, score } from '../study/study.mjs'

test('formats are balanced by task, reviewer and starting position', () => {
  const tasks = ['a', 'b', 'c', 'd']
  const plan = assign(8, tasks)
  const half = (items) => assert.equal(items.filter((i) => i.format === 'handoff').length, items.length / 2)
  for (const { items } of plan) {
    half(items)
    assert.deepEqual(items.map((i) => i.task).sort(), tasks)
  }
  for (const task of tasks) half(plan.flatMap((p) => p.items.filter((i) => i.task === task)))
  half(plan.map((p) => p.items[0]))
  assert.throws(() => assign(3, tasks), /even number/)
  assert.throws(() => assign(2, ['a', 'a']), /unique/)
})

test('sessions hide the key and scoring restores the format', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'study-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const tasks = ['one', 'two'].map((id) => ({ id, run: id, decision: 'hold', issue: 'SECRET ' + id }))
  for (const { id } of tasks) {
    mkdirSync(join(dir, id))
    const run = {
      stage: 'human',
      task: { title: id, intent: 'Intent' },
      diff: '+<b>$&</b>',
      events: [
        { stage: 'build', note: 'Note' },
        { stage: 'verify', evidence: [{ pass: true }] },
      ],
    }
    writeFileSync(join(dir, id, 'run.json'), JSON.stringify(run))
    writeFileSync(join(dir, id, 'review.html'), '<p>Full review</script></p>')
  }
  const file = join(dir, 'study.json')
  const out = join(dir, 'out')
  writeFileSync(file, JSON.stringify({ reviewers: 2, tasks }))
  prepare(file, out)
  const page = readFileSync(join(out, 'r1.html'), 'utf8')
  assert.doesNotMatch(page, /SECRET|handoff|"plain"/i)
  assert.equal(page.match(/<\/script>/g).length, 1)
  const session = JSON.parse(page.match(/const session = (.*)/)[1])
  assert.match(session.items[0].page, /1 of 1 checks passed[^]*\+&lt;b&gt;\$&amp;&lt;\/b&gt;/)
  assert.match(session.items[1].page, /Full review/)

  const answer = (task, decision, confidence, seconds) => ({ task, decision, confidence, seconds, missing: 'x' })
  const key = JSON.parse(readFileSync(join(out, 'private-key.json')))
  const responses = [
    { reviewer: 'r1', answers: [answer('one', 'proceed', 5, 10), answer('two', 'hold', 3, 20)] },
    { reviewer: 'r2', answers: [answer('one', 'hold', 4, 30), answer('two', 'proceed', 2, 40)] },
  ]
  const result = score(key, responses)
  assert.deepEqual(result.summary, {
    plain: { answers: 2, correct: 0, confidentWrong: 1, medianSeconds: 25 },
    handoff: { answers: 2, correct: 2, confidentWrong: 0, medianSeconds: 25 },
  })
  assert.ok(result.grading.every((row) => !('format' in row) && !('reviewer' in row)))
  assert.throws(() => score(key, [responses[0], responses[0]]), /repeated/)
  assert.throws(() => score(key, [{ reviewer: 'r1', answers: [] }]), /incomplete/)
})
