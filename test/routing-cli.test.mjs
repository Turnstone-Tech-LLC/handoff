import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'

function setup(t, extra = {}) {
  const root = mkdtempSync(tmpdir() + '/handoff-cli-')
  t.after(() => rmSync(root, { recursive: true }))
  for (const name of ['base', 'work']) cpSync('example/todo', root + '/' + name, { recursive: true })
  const task = {
    title: 'Filters',
    intent: 'Explain the filters',
    kind: 'explain',
    minimum: 'none',
    mode: 'guided',
    allowAnswer: true,
    ...extra,
  }
  writeFileSync(root + '/task.json', JSON.stringify(task))
  const cli = (cmd, args = [], input) =>
    execFileSync(process.execPath, ['src/cli.mjs', cmd, root, ...args], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      stdio: 'pipe',
    })
  const read = () => JSON.parse(readFileSync(root + '/eval.json'))
  cli('init', [root + '/task.json', 'example/adapter.mjs'])
  return { cli, root, read }
}

test('guided choice is separate from approval and measurable via the CLI', (t) => {
  const { cli, root, read } = setup(t)
  assert.equal(JSON.parse(cli('next')).recommendation.calls, 1)
  const module = root + '/transport.mjs'
  writeFileSync(
    module,
    `
    import {writeFileSync} from 'node:fs'
    writeFileSync(new URL('./loaded',import.meta.url),'')
    export function invoke(c,work,measure,selection){
      if(selection.effort!=='medium')throw Error('Effort not routed')
      measure({model:'fixture',effort:selection.effort,input:40,output:10,cached:12})
      return c.role==='review'?{accept:true,why:'Confirmed'}:{note:'Both show all tasks.',input:900}
    }
  `,
  )
  const drive = () => cli('drive', ['example/adapter.mjs', module])
  assert.throws(drive)
  assert(!existsSync(root + '/loaded'))
  assert.throws(() => cli('record', ['intake'], { note: 'accept' }))
  cli('choose', [], { action: 'discuss', reason: 'Check scope' })
  assert.equal(read().stage, 'intake')
  cli('choose', [], { action: 'adjust', effort: 'medium', review: true, reason: 'Check the claims' })
  assert.equal(drive().trim(), 'human')
  const e = read()
  assert.equal(e.routing.length, 2)
  assert.equal(e.decisions.length, 0)
  assert.equal(e.efficiency.calls, 2)
  assert.equal(e.efficiency.input, 80)
  assert.equal(e.tokens, 100)
  assert.equal(e.efficiency.cached, 24)
  assert.deepEqual(
    e.invocations.map((c) => c.model),
    ['fixture', 'fixture'],
  )
  const before = readFileSync(root + '/run.json')
  const trends = JSON.parse(execFileSync(process.execPath, ['src/cli.mjs', 'trends', root + '/eval.json']))
  assert(trends.experiments.some((e) => e.code === 'adjustment'))
  assert.deepEqual(readFileSync(root + '/run.json'), before)
})

for (const missing of [false, true])
  test('failed panel with ' + (missing ? 'partial' : 'complete') + ' usage', (t) => {
    const { cli, root, read } = setup(t, { mode: 'adaptive', reviewers: ['One', 'Two'] })
    writeFileSync(
      root + '/error.mjs',
      `
    export function invoke(c,work,measure){
      measure({input:${missing} && c.name==='Two' ? null : 1,output:2})
      if(c.name==='Two')throw Error('interrupted')
      return c.role==='review'?{accept:true,why:'Checked'}:{note:'Both show all tasks.'}
    }
  `,
    )
    cli('drive', ['example/adapter.mjs', root + '/error.mjs'])
    const e = read()
    assert.equal(e.stage, 'blocked')
    assert.equal(e.efficiency.calls, 3)
    assert.equal(e.efficiency.input, missing ? null : 3)
    assert.equal(e.tokens, missing ? null : 9)
    const html = readFileSync(root + '/review.html', 'utf8')
    assert(html.includes('Tokens: ' + (missing ? 'unknown' : '9')))
    assert.equal(e.efficiency.failed, 1)
    assert.equal(e.efficiency.cached, null)
    assert.equal(e.invocations.at(-1).ok, false)
  })
