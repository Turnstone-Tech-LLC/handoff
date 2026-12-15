import { mkdirSync, cpSync, writeFileSync, readFileSync, mkdtempSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import * as adapter from './adapter.mjs'
import { render } from '../src/report.mjs'
import { snapshot, tiers, start } from '../src/controller.mjs'
mkdirSync('.runs', { recursive: true })
mkdirSync('reports', { recursive: true })
const root = mkdtempSync('.runs/demo-')
const cases = [
  [
    'guide',
    'Explain the filters',
    'README.md',
    'browser.',
    'browser. All shows every task. Active is intended to hide completed items, but currently shows them too.',
    'The guide omits the filter.',
    'Check the wording against the intended behavior.',
  ],
  [
    'count',
    'Simplify the remaining count',
    'list.js',
    'item.done === false',
    '!item.done',
    'The comparison repeats the boolean contract.',
    'Do imported items always provide a boolean?',
  ],
  [
    'title',
    'Name the default list',
    'list.js',
    "'Today'",
    "'Studio tasks'",
    'Today implies a date filter that does not exist.',
    'Look for a clear title without implying a due date.',
  ],
  [
    'active',
    'Keep completed tasks out of Active',
    'list.js',
    'return items\n',
    'return active ? items.filter(item => !item.done) : items\n',
    'The list ignored the selected filter. The counter was already correct.',
    'When a task disappears, where does keyboard focus go?',
  ],
]
const rows = []
for (const [i, [id, title, file, from, to, cause, focus]] of cases.entries()) {
  const dir = root + '/' + id,
    level = tiers[i]
  mkdirSync(dir)
  for (const name of ['base', 'work']) cpSync('example/todo', dir + '/' + name, { recursive: true })
  const task = {
    title,
    regression: i === 3,
    ...(i === 2 ? { expectedLabel:'Studio tasks' } : {}),
    minimum: level,
    intent:
      i === 3
        ? 'Show only unfinished tasks in Active. Keep every task in All, in its original order.'
        : title,
    demo: true,
    ...(i === 3
      ? { mode: 'adaptive', kind: 'regression', reviewers: ['Behavior', 'Data', 'Accessibility'] }
      : {}),
  }
  writeFileSync(dir + '/task.json', JSON.stringify(task))
  function cli(cmd, args = [], data) {
    execFileSync(process.execPath, ['src/cli.mjs', cmd, dir, ...args], { input: JSON.stringify(data) })
  }
  const json = (name) => JSON.parse(readFileSync(dir + '/' + name + '.json'))
  const step = (role, note, fields) => cli('record', [role], { note, ...fields })
  cli('init', [dir + '/task.json', 'example/adapter.mjs'])
  if (i === 3) {
    const pending = start({ ...task, mode: 'guided' }, dir + '/base')
    writeFileSync('reports/intake.html', render(pending))
  } else {
    step('plan', cause, { level, criteria: task.intent })
    if (i) step('skeptic', focus, { accept: true })
  }
  const path = dir + '/work/' + file
  writeFileSync(path, readFileSync(path, 'utf8').replace(from, to))
  step('build', i === 3 ? 'Filter at display time. Leave the stored list and counter alone.' : title, {
    cause,
    focus,
  })
  cli('verify', ['example/adapter.mjs'])
  const candidate = json('run').candidate
  if (json('run').stage !== 'review') throw Error('Unexpected check failure: ' + id)
  const votes =
    i === 3
      ? [
          { name: 'Behavior', accept: true, why: 'Only the two unfinished tasks remain in Active.' },
          { name: 'Data', accept: true, why: 'The filter returns a new list. All still has three tasks.' },
          {
            name: 'Accessibility',
            accept: false,
            why: 'Replacing the list may lose focus. Test keyboard navigation before shipping.',
          },
        ]
      : [{ name: 'Scope', accept: true, why: 'The change stays within the requested scope.' }]
  step('review', focus, { candidate, votes })
  step(
    'eval',
    i === 3
      ? 'The regression check distinguishes the versions. It says nothing about focus.'
      : 'Narrow scope; no extra build requested.',
    {
      fit: i === 3 ? 'too-light' : 'appropriate',
      gap: i === 3 ? 'Focus after removal' : 'No browser coverage',
      next: i === 3 ? 'Add a keyboard-only completion scenario.' : 'Keep the same tier unless scope expands.',
    },
  )
  for (const suffix of ['review.html', 'eval.json'])
    copyFileSync(dir + '/' + suffix, 'reports/' + id + '.' + suffix)
  // A direct path applies the identical edit and runs one standard check, no graph.
  const direct = adapter.test(adapter.build(snapshot(dir + '/work').files))
  const e = json('eval')
  rows.push({
    id,
    level,
    direct: { builds: 1, checks: 1, pass: direct.ok },
    handoff: {
      builds: e.builds,
      checks: e.checks,
      pass: e.checks ? e.verification.every((x) => x.pass) : null,
      ms: e.ms,
    },
  })
}
// Negative control: same bug, cosmetic edit. Both paths see the same work tree.
const control = root + '/control'
mkdirSync(control)
for (const name of ['base', 'work']) cpSync('example/todo', control + '/' + name, { recursive: true })
writeFileSync(control + '/work/README.md', 'Filter bug intentionally left in place.')
const { record, check } = await import('../src/controller.mjs')
const state = start(
  {
    title: 'Negative control',
    intent: 'Active must hide completed tasks',
    minimum: 'full',
    regression: true,
  },
  control + '/base',
)
record(state, 'plan', { level: 'full', criteria: state.task.intent, note: 'Compare filter results' })
record(state, 'skeptic', { accept: true, note: 'Reproduce first' })
record(state, 'build', { note: 'Cosmetic change', cause: 'Filter ignored', focus: 'Active' })
check(state, control + '/base', control + '/work', adapter)
const direct = adapter.test(adapter.build(snapshot(control + '/work').files))
const negative = {
  directAccepted: direct.ok,
  handoffNext: state.stage,
  evidence: state.events.at(-1).evidence,
}
if (!direct.ok || state.stage !== 'build') throw Error('Negative control failed')
writeFileSync('reports/comparison.json', JSON.stringify({ rows, negative }, null, 2))
console.table(
  rows.map((r) => ({
    id: r.id,
    direct: r.direct.checks,
    handoff: r.handoff.checks,
    builds: r.handoff.builds,
    ms: r.handoff.ms,
  })),
)
console.log(root)
