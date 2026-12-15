import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { snapshot } from '../src/controller.mjs'
import * as adapter from '../example/adapter.mjs'
test('count alone misses the broken Active filter', () => {
  const model = adapter.build(snapshot('example/todo').files)
  assert(adapter.test(model).ok)
  assert(!adapter.regression(model).ok)
})
test('fresh demo includes docs skip, layered checks and a failing control', (t) => {
  const cwd = mkdtempSync(tmpdir() + '/handoff-demo-')
  t.after(() => rmSync(cwd, { recursive: true }))
  for (const folder of ['example', 'src']) cpSync(folder, cwd + '/' + folder, { recursive: true })
  execFileSync(process.execPath, ['example/demo.mjs'], { cwd })
  const { rows, negative } = JSON.parse(readFileSync(cwd + '/reports/comparison.json'))
  assert.deepEqual(
    rows.map((r) => r.handoff.checks),
    [0, 1, 2, 4],
  )
  assert.match(readFileSync(cwd + '/reports/intake.html', 'utf8'), /Awaiting a routing decision/)
  const report = JSON.parse(readFileSync(cwd + '/reports/active.eval.json'))
  assert.equal(report.recommendation.calls, 4)
  assert.equal(report.efficiency.calls, null)
  assert.equal(report.routing[0].by, 'policy')
  assert.equal(negative.directAccepted, true)
  assert.equal(negative.handoffNext, 'build')
})
