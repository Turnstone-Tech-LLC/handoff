// Extends the measured adapter without editing it. Pin both files when you record a run.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import * as measured from '../uncertain/adapter.mjs'

export { minimum, test, smoke } from '../uncertain/adapter.mjs'

function exercise() {
  const api = require('./index')
  const store = require('./sample')()
  store.orders[0].refunds.push({ eventId: 'old', cents: 20 })
  const observe = (fn) => {
    try {
      return fn()
    } catch (error) {
      return String(error)
    }
  }
  console.log(
    JSON.stringify([
      observe(() => api.dashboard(store, '2026-01-15')),
      observe(() => api.csv(store, '2026-01-15')),
      observe(() => api.unallocated(store)),
    ]),
  )
}

export function build(files) {
  const cwd = mkdtempSync(join(tmpdir(), 'undated-'))
  try {
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, name)), { recursive: true })
      writeFileSync(join(cwd, name), content)
    }
    const run = spawnSync(process.execPath, ['-e', '(' + exercise.toString() + ')()'], {
      cwd,
      timeout: 5000,
      encoding: 'utf8',
      env: { TZ: 'UTC' },
    })
    return { ...measured.build(files), undated: JSON.parse(run.stdout) }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

const expected = JSON.stringify([
  1250,
  'date,net_cents\n2026-01-15,1250\n',
  [{ orderId: 'a', eventId: 'old', cents: 20 }],
])

export function regression(model) {
  const dates = measured.regression(model)
  const undated = JSON.stringify(model.undated)
  return {
    ok: dates.ok && undated === expected,
    reproduced: dates.reproduced,
    detail: dates.detail + ' · Undated refund: observed ' + undated + ', expected ' + expected,
  }
}

// Scope alone cannot show that a financial total is complete.
export const reviewReason = () =>
  'Financial reporting change. Check that no refund disappears from view and that callers still work.'
