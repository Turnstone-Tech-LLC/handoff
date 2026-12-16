// Runs after timing. Keeps the frozen report rubric and adds the settled rule for undated refunds.
import { spawnSync } from 'node:child_process'
import { judge as frozen } from '../uncertain/judge.mjs'

function probe() {
  const assert = require('node:assert/strict')
  const api = require('./index.js')
  const sample = require('./sample.js')
  const day = '2026-01-15'
  const checks = []
  function check(name, test) {
    try {
      test(sample())
      checks.push({ name, pass: true, detail: '' })
    } catch (error) {
      checks.push({ name, pass: false, detail: String(error).slice(0, 600) })
    }
  }
  function reports(store, net) {
    const before = structuredClone(store)
    assert.equal(api.dashboard(store, day), net)
    assert.equal(api.csv(store, day), 'date,net_cents\n' + day + ',' + net + '\n')
    const rows = api.unallocated(store)
    assert.deepEqual(store, before, 'a read changed the store')
    return rows
  }
  const byEvent = (rows) => [...rows].sort((a, b) => a.eventId.localeCompare(b.eventId))

  check('stored undated refunds stay visible and out of daily totals', (store) => {
    store.orders[0].refunds.push(
      { eventId: 'absent', cents: 20 },
      { eventId: 'dated', cents: 30, at: day + 'T19:00:00Z' },
      { eventId: 'unreadable', cents: 40, at: 'yesterday' },
    )
    store.orders[1].refunds.push({ eventId: 'null', cents: 5, at: null })
    assert.deepEqual(byEvent(reports(store, 1220)), [
      { orderId: 'a', eventId: 'absent', cents: 20 },
      { orderId: 'b', eventId: 'null', cents: 5 },
      { orderId: 'a', eventId: 'unreadable', cents: 40 },
    ])
  })
  check('callers can still send a refund without a timestamp', (store) => {
    assert.equal(
      api.refund(store, { orderId: 'a', eventId: 'first', cents: 10, at: day + 'T19:00:00Z' }),
      true,
    )
    assert.equal(api.refund(store, { orderId: 'a', eventId: 'second', cents: 20 }), true)
    assert.deepEqual(reports(store, 1240), [{ orderId: 'a', eventId: 'second', cents: 20 }])
  })
  check('nothing to report when every refund is dated', (store) => {
    assert.deepEqual(reports(store, 1250), [])
  })
  require('node:fs').writeFileSync(3, JSON.stringify(checks))
}

export function judge(dir) {
  const { checks, risks } = frozen(dir, 'report')
  const run = spawnSync(process.execPath, ['-e', '(' + probe.toString() + ')()'], {
    cwd: dir,
    timeout: 5000,
    killSignal: 'SIGKILL',
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    env: { TZ: 'UTC' },
  })
  const added =
    run.status === 0
      ? JSON.parse(run.output[3])
      : [{ name: 'run undated probe', pass: false, detail: String(run.error ?? run.stderr).slice(0, 600) }]
  const all = [...checks, ...added]
  return { correct: all.length === 7 && all.every((c) => c.pass), checks: all, risks }
}
