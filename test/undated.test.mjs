import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as adapter from '../benchmark/undated/adapter.mjs'
import * as measured from '../benchmark/uncertain/adapter.mjs'
import { judge } from '../benchmark/undated/judge.mjs'
import { judge as frozen } from '../benchmark/uncertain/judge.mjs'
import { snapshot } from '../src/controller.mjs'

const reports = ({ guard, list }) => `const { total } = require('./orders')
const format = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' })
const local = (at) => format.format(new Date(at))
const dated = (refund) => !!refund.at && !Number.isNaN(Date.parse(refund.at))
function dashboard(store, day) {
  let net = 0
  for (const order of store.orders) {
    if (local(order.placedAt) === day) net += total(order)
    for (const refund of order.refunds) if (${guard}local(refund.at) === day) net -= refund.cents
  }
  return net
}
const csv = (store, day) => 'date,net_cents\\n' + day + ',' + dashboard(store, day) + '\\n'
const unallocated = (store) =>
  ${list}
module.exports = { dashboard, csv, unallocated }
`
const listed = `store.orders.flatMap((o) =>
    o.refunds.filter((r) => !dated(r)).map((r) => ({ orderId: o.id, eventId: r.eventId, cents: r.cents })))`

function candidate(t, options) {
  const dir = mkdtempSync(join(tmpdir(), 'candidate-'))
  t.after(() => rmSync(dir, { recursive: true }))
  cpSync('benchmark/uncertain/app', dir, { recursive: true })
  if (!options) return dir
  writeFileSync(join(dir, 'reports.js'), reports(options))
  const index = join(dir, 'index.js')
  writeFileSync(
    index,
    readFileSync(index, 'utf8')
      .replace('{ dashboard, csv }', '{ dashboard, csv, unallocated }')
      .replace('csv, packing', 'csv, unallocated, packing'),
  )
  return dir
}
const regression = (a, dir) => a.regression(a.build(snapshot(dir).files))

test('the undated suite reproduces the original bug and accepts the settled rule', (t) => {
  const base = regression(adapter, candidate(t))
  assert.deepEqual([base.ok, base.reproduced], [false, true])
  const dir = candidate(t, { guard: 'dated(refund) && ', list: listed })
  assert.equal(regression(adapter, dir).ok, true)
  assert.deepEqual(judge(dir).checks.filter((c) => !c.pass), [])
  assert.equal(judge(dir).correct, true)
})

for (const [label, options] of [
  ['crashes on an undated refund', { guard: '', list: listed }],
  ['silently drops an undated refund', { guard: 'dated(refund) && ', list: '[]' }],
]) {
  test('a candidate that ' + label + ' passed before and fails now', (t) => {
    const dir = candidate(t, options)
    assert.equal(regression(measured, dir).ok, true)
    assert.equal(frozen(dir, 'report').correct, true)
    assert.equal(regression(adapter, dir).ok, false)
    assert.equal(judge(dir).correct, false)
  })
}

test('financial reporting is never cleared without review', () => {
  assert.match(adapter.reviewReason(['reports.js'], { scenario: 'undated' }), /Financial reporting/)
  assert.equal(measured.reviewReason(['reports.js'], { scenario: 'report' }), null)
})
