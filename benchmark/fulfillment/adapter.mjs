// Only for this trusted local exercise. Subprocesses are not a security boundary.
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
export const minimum = () => 'full'
function exercise() {
  const api = require('./index'),
    fixture = require('./sample')
  const observe = (fn) => {
    try {
      return fn(fixture())
    } catch (e) {
      return String(e)
    }
  }
  console.log(
    JSON.stringify({
      smoke: observe((s) => [api.total(s.orders[0]), api.packing(s).length]),
      refund: observe((s) => {
        const r = { orderId: 'a', eventId: 'p', at: '2026-01-15T21:00:00Z', cents: 100 }
        api.refund(s, r)
        return [api.refund(s, { ...r, at: '2026-01-15T21:01:00Z' }), s.orders[0].refunds.length]
      }),
      split: observe((s) => {
        api.cancel(s, 'a', { sku: 'tea', qty: 1 })
        return [s.stock.tea, api.total(s.orders[0]), api.packing(s).length]
      }),
      report: observe((s) => {
        s.orders[0].placedAt = '2026-01-16T01:00:00Z'
        return [api.dashboard(s, '2026-01-15'), api.csv(s, '2026-01-15')]
      }),
    }),
  )
}
export function build(files) {
  const cwd = mkdtempSync(join(tmpdir(), 'dispatch-'))
  try {
    for (const [name, content] of Object.entries(files)) {
      const f = join(cwd, name)
      mkdirSync(dirname(f), { recursive: true })
      writeFileSync(f, content)
    }
    const run = (args) =>
      spawnSync(process.execPath, args, { cwd, timeout: 10000, encoding: 'utf8', env: { TZ: 'UTC' } })
    const t = run(['--test'])
    const p = run(['-e', '(' + exercise.toString() + ')()'])
    return {
      test: { ok: t.status === 0, detail: (t.stdout + t.stderr).slice(-600) || 'No test output' },
      ...JSON.parse(p.stdout),
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
const result = (actual, expected) => ({
  ok: JSON.stringify(actual) === JSON.stringify(expected),
  detail: 'Observed ' + JSON.stringify(actual) + ', expected ' + JSON.stringify(expected),
})
export const test = (m) => m.test
export const smoke = (m) => result(m.smoke, [1250, 2])
export function regression(m, t) {
  const payment = t.scenario === 'refund'
  const value = m[t.scenario]
  return {
    ...result(value, payment ? [false, 1] : [1250, 'date,net_cents\n2026-01-15,1250\n']),
    reproduced: result(value, payment ? [true, 2] : [0, 'date,net_cents\n2026-01-15,0\n']).ok,
  }
}
export const acceptance = (m) => result(m.split, [6, 1000, 2])
