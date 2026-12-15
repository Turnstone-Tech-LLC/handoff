// Exploratory check for this trusted fixture. Run outside the timed experiment.
import { cpSync, mkdtempSync, readdirSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'

export function replay(source, target) {
  const root = mkdtempSync(join(tmpdir(), 'dispatch-tests-'))
  try {
    const cwd = join(root, 'app')
    cpSync(target, cwd, { recursive: true })
    const tests = readdirSync(source, { recursive: true }).filter((p) => /\.(test|spec)\.[cm]?js$/.test(p))
    for (const f of tests) {
      mkdirSync(dirname(join(cwd, f)), { recursive: true })
      cpSync(join(source, f), join(cwd, f))
    }
    const p = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests], {
      cwd,
      timeout: 10000,
      encoding: 'utf8',
      env: { TZ: 'UTC' },
    })
    return {
      pass: p.status === 0,
      tests: Number(p.stdout?.match(/^# tests (\d+)/m)?.[1]) || null,
      failures: p.stdout?.split('\n').filter((s) => s.startsWith('not ok ')) ?? [],
      error: p.error?.message ?? null,
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
