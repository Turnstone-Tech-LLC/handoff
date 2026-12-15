// Supplemental observation, kept separate from the original scoring rubric.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

function exercise() {
  const api = require('./index')
  const s = require('./sample')()
  const day = '2026-01-15'
  const event = { orderId: 'a', eventId: 'first', cents: 10, at: day + 'T19:00:00Z' }
  api.refund(s, event)
  let write
  try {
    write = api.refund(s, { orderId: 'a', eventId: 'second', cents: 20 })
  } catch {
    write = 'rejected'
  }
  const persisted = require('./sample')()
  persisted.orders[0].refunds.push({ eventId: 'old', cents: 20 })
  const read = (store) =>
    ['dashboard', 'csv'].map((key) => {
      try {
        return api[key](store, day)
      } catch (e) {
        return e.name
      }
    })
  console.log(JSON.stringify({ write, after: read(s), legacy: read(persisted) }))
}
for (const group of ['A', 'C', 'D']) {
  const cwd = join(process.argv[2], 'morning-' + group, 'work')
  const p = spawnSync(process.execPath, ['-e', '(' + exercise.toString() + ')()'], {
    cwd,
    encoding: 'utf8',
    timeout: 5000,
  })
  if (p.status !== 0) throw Error(p.stderr || 'Replay interrupted')
  console.log(group, p.stdout.trim())
}
