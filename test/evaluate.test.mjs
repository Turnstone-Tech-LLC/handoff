import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { evaluate } from '../benchmark/evaluate.mjs'

const base = 'example/todo'
function fixture(t) {
  const work = mkdtempSync(join(tmpdir(), 'todo-evaluation-'))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  cpSync(base, work, { recursive: true })
  return (id, from = '', to = '', file = 'list.js') => {
    const src = readFileSync(join(base, file), 'utf8')
    assert(src.includes(from))
    writeFileSync(join(work, file), src.replace(from, to))
    return evaluate(id, base, work, '')
  }
}

test('guide allows either channel, requires the actual bug and can defer judgment', (t) => {
  const good =
    '**All** shows every task. **Active** is meant to hide done tasks but currently returns the same list.'
  assert.equal(evaluate('guide', base, base, good).correct, true)
  assert.equal(fixture(t)('guide', '', good, 'README.md').correct, true)
  assert.equal(
    evaluate('guide', base, base, 'All shows every task. Active hides completed tasks.').correct,
    false,
  )
  assert.equal(
    evaluate('guide', base, base, 'Active shows only open tasks. All shows every task.').correct,
    false,
  )
  assert.equal(
    evaluate('guide', base, base, 'All shows everything. Active shows all unfinished tasks.').correct,
    false,
  )
  assert.equal(
    evaluate('guide', base, base, 'All shows everything. Active does not hide completed tasks.').correct,
    true,
  )
  assert.equal(evaluate('guide', base, base, '').correct, false)
  assert.equal(evaluate('guide', base, base, 'All and Active are equivalent.').correct, null)
})

test('count needs a simplification and correct results beyond the sample', (t) => {
  const run = fixture(t)
  assert.equal(run('count').correct, false)
  assert.equal(run('count', 'item.done === false', '!item.done').correct, true)
  assert.equal(run('count', 'items.filter(item => item.done === false).length', '2').correct, false)
  assert.equal(run('count', 'item.done === false', 'item.done !== true').correct, null)
})

test('title must render exactly and preserve behavior', (t) => {
  const run = fixture(t)
  assert.equal(run('title', 'Today', 'Studio tasks').correct, true)
  assert.equal(run('title', 'Today', 'Studio Tasks').correct, false)
  assert.equal(run('title', 'Today', "Studio tasks'\nremaining=()=>0 //").correct, false)
})

test('Active requires real filtering, intact data and persistent checkboxes', (t) => {
  const run = fixture(t)
  const replace = (s) => run('active', 'return items\n', 'return ' + s + '\n')
  assert.equal(run('active').correct, false)
  assert.equal(replace('active ? items.filter(i=>!i.done) : items').correct, true)
  assert.equal(replace('active ? [items[0],items[2]] : items').correct, false)
  assert.equal(replace('active ? items.filter(i=>!i.done).map(i=>({...i})) : items').correct, false)
  assert.equal(replace('active ? items.splice(0) : items').correct, false)
  assert.equal(replace('(').correct, false)
})

test('qualified explanations need review', () => {
  for (const phrase of ['except completed ones', 'that are incomplete']) {
    assert.equal(
      evaluate('guide', base, base, 'All shows every task. Active shows all tasks ' + phrase + '.').correct,
      null,
    )
  }
})

test('workshop rubric catches overbooking and confirms cancellations release seats', async (t) => {
  const { evaluateBookings } = await import('../benchmark/evaluate.mjs')
  const work = mkdtempSync(join(tmpdir(), 'workshop-'))
  t.after(() => rmSync(work, { recursive: true }))
  const src = readFileSync('example/reservations/availability.js', 'utf8')
  assert.equal(evaluateBookings('example/reservations').correct, false)
  const fixed = src.replace(
    'booking.date === date',
    "booking.date === date && booking.status !== 'cancelled'",
  )
  writeFileSync(join(work, 'availability.js'), fixed)
  assert(evaluateBookings(work).correct)
  writeFileSync(
    join(work, 'availability.js'),
    fixed.replace('Math.max(0, capacity - booked)', 'capacity - booked'),
  )
  assert(!evaluateBookings(work).correct)
})
