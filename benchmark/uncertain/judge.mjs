import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

function probe(id) {
  const assert = require('node:assert/strict')
  const api = require('./index.js')
  const checks = []
  const day = '2026-01-16'
  const placedAt = day + 'T17:00:00Z'
  const tea = qty => ({ sku: 'tea', qty, price: 125 })
  const mug = { sku: 'mug', qty: 1, price: 400 }
  const order = (id, status, lines) => ({ id, status, placedAt, lines, refunds: [] })
  function check(name, test) {
    const store = {
      stock: { tea: 4, mug: 1 },
      orders: [
        order('x', 'paid', [tea(2), { ...mug }]),
        order('y', 'shipped', [tea(4)]),
        order('z', 'paid', [tea(1)]),
        order('w', 'cancelled', [tea(5)])
      ]
    }
    try {
      test(store)
      checks.push({ name, pass: true, detail: '' })
    } catch (error) {
      checks.push({ name, pass: false, detail: String(error).slice(0, 600) })
    }
  }
  function read(store, method, ...args) {
    const before = structuredClone(store)
    const result = api[method](store, ...args)
    assert.deepEqual(store, before, method + ' changed its input')
    return result
  }
  function daily(store, date, expected) {
    assert.equal(read(store, 'dashboard', date), expected)
    assert.equal(read(store, 'csv', date), 'date,net_cents\n' + date + ',' + expected + '\n')
  }
  check('existing totals, sales and detailed packing', store => {
    assert.equal(read(store.orders[0], 'total'), 650)
    daily(store, day, 1275)
    assert.deepEqual(read(store, 'packing'), [
      { orderId: 'x', sku: 'tea', qty: 2 },
      { orderId: 'x', sku: 'mug', qty: 1 },
      { orderId: 'z', sku: 'tea', qty: 1 }
    ])
  })
  check('full cancellation and ordinary refund', store => {
    api.cancel(store, 'z')
    assert.equal(store.orders[2].status, 'cancelled')
    assert.deepEqual(store.stock, { tea: 5, mug: 1 })
    assert.equal(read(store.orders[2], 'total'), 0)
    assert.equal(api.refund(store, { orderId: 'x', eventId: 'e', cents: 25, at: placedAt }), true)
    assert.equal(read(store, 'dashboard', day), 1125)
    const before = structuredClone(store)
    assert.throws(() => api.cancel(store, 'x'))
    assert.deepEqual(store, before)
  })

  if (id === 'report') {
    check('winter midnight and separate refund days', store => {
      store.orders[0].placedAt = '2026-01-16T04:59:59Z'
      store.orders[1].placedAt = '2026-01-16T05:00:00Z'
      store.orders[0].refunds = [
        { eventId: 'a', cents: 40, at: '2026-01-17T04:59:59Z' },
        { eventId: 'b', cents: 70, at: '2026-01-17T05:00:00Z' }
      ]
      store.orders[1].refunds = [{ eventId: 'c', cents: 30, at: '2026-01-16T23:30:00-08:00' }]
      daily(store, '2026-01-15', 650)
      daily(store, day, 585)
      daily(store, '2026-01-17', -100)
    })
    check('daylight saving midnight and explicit offsets', store => {
      store.orders[0].placedAt = '2026-03-09T03:59:59Z'
      store.orders[1].placedAt = '2026-03-09T04:00:00Z'
      store.orders[2].placedAt = '2026-03-08T22:00:00-07:00'
      daily(store, '2026-03-08', 650)
      daily(store, '2026-03-09', 625)
      daily(store, '2026-03-10', 0)
    })
  }
  if (id === 'packing') {
    function compact(store, expected) {
      const rows = read(store, 'packing', { compact: true })
      assert.ok(Array.isArray(rows))
      assert.deepEqual([...rows].sort((a,b) => a.sku.localeCompare(b.sku)), expected)
    }
    check('combine outstanding units across paid orders', store => {
      compact(store, [{ sku: 'mug', qty: 1 }, { sku: 'tea', qty: 3 }])
      store.orders[0].lines = [tea(1)]
      compact(store, [{ sku: 'tea', qty: 2 }])
    })
    check('no paid units', store => {
      store.orders = store.orders.filter(o => o.status !== 'paid')
      compact(store, [])
    })
  }
  if (id === 'priority') {
    check('unique existing string IDs only', store => {
      const ids = read(store, 'attention')
      assert.ok(Array.isArray(ids))
      assert.equal(new Set(ids).size, ids.length)
      for (const value of ids) {
        assert.equal(typeof value, 'string')
        assert.ok(store.orders.some(o => o.id === value))
      }
    })
    check('empty store', () => {
      assert.deepEqual(read({ orders: [], stock: {} }, 'attention'), [])
    })
  }
  require('node:fs').writeFileSync(3, JSON.stringify(checks))
}

export function judge(dir, id) {
  if (!['report', 'packing', 'priority'].includes(id)) throw Error('Unknown task')
  const risks = id === 'priority' ? ['Attention criteria remain unresolved. Passing checks establish interface compatibility only.'] : []
  const temp = mkdtempSync(join(tmpdir(), 'uncertain-'))
  try {
    const cwd = join(temp, 'app')
    cpSync(dir, cwd, { recursive: true, filter: path => !['.git', '.tmp', 'node_modules'].includes(basename(path)) })
    const run = spawnSync(process.execPath, ['-e', '(' + probe.toString() + ')(' + JSON.stringify(id) + ')'], {
      cwd, timeout: 5000, killSignal: 'SIGKILL', encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe', 'pipe'], env: { TZ: 'UTC' }
    })
    if (run.status !== 0) throw Error(run.error?.message || run.stderr || 'Probe exited abnormally')
    const checks = JSON.parse(run.output[3])
    return { correct: checks.length === 4 && checks.every(c => c.pass), checks, risks }
  } catch (error) {
    return { correct: false, checks: [{ name: 'run evaluator', pass: false, detail: String(error).slice(0, 600) }], risks }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
