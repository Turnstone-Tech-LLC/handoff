// Prepare counterbalanced review sessions from finished runs, then score the answers.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const formats = ['plain', 'handoff']
const decisions = ['proceed', 'hold']
const h = (value) =>
  String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Reviewers work in pairs. Both see the same task order with opposite formats, so every task and
// every starting position is balanced across formats.
export function assign(reviewers, tasks) {
  assert(Number.isInteger(reviewers) && reviewers >= 2 && reviewers % 2 === 0, 'use an even number of reviewers')
  assert(tasks.length >= 2 && new Set(tasks).size === tasks.length, 'at least two unique tasks required')
  return Array.from({ length: reviewers }, (_, i) => ({
    reviewer: 'r' + (i + 1),
    items: tasks.map((_, position) => ({
      task: tasks[(position + Math.floor(i / 2)) % tasks.length],
      format: formats[(i + position) % 2],
    })),
  }))
}

// What a reviewer usually gets: the request, the author's summary, a check count and the diff.
export function plain(run) {
  const build = run.events.findLast((e) => e.stage === 'build')
  const checks = run.events.findLast((e) => e.evidence)?.evidence ?? []
  return `<!DOCTYPE html><meta charset="utf-8"><style>body{font:16px/1.5 system-ui;margin:24px;max-width:78ch}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>
<h1>${h(run.task.title)}</h1><p>${h(run.task.intent)}</p><h2>Summary</h2><p>${h(build.note)}</p>
<p>${checks.filter((c) => c.pass).length} of ${checks.length} checks passed.</p><h2>Diff</h2><pre>${h(run.diff || 'No files changed.')}</pre>`
}

function load(task, root) {
  assert.match(task.id, /^[-\w]+$/, 'simple task id required')
  assert(decisions.includes(task.decision) && task.issue?.trim(), 'write the key before preparing: ' + task.id)
  const dir = resolve(root, task.run)
  const run = JSON.parse(readFileSync(join(dir, 'run.json')))
  assert.equal(run.stage, 'human', 'finished unsigned handoff required: ' + task.id)
  return { plain: plain(run), handoff: readFileSync(join(dir, 'review.html'), 'utf8') }
}

export function prepare(file, out) {
  const { reviewers, tasks } = JSON.parse(readFileSync(file))
  const plan = assign(reviewers, tasks.map((t) => t.id))
  const pages = Object.fromEntries(tasks.map((t) => [t.id, load(t, dirname(file))]))
  const template = readFileSync(new URL('session.html', import.meta.url), 'utf8')
  mkdirSync(out)
  for (const { reviewer, items } of plan) {
    // Never put the key or the format label in a session. The full review still shows its own branding.
    const session = { reviewer, items: items.map(({ task, format }) => ({ task, page: pages[task][format] })) }
    const data = JSON.stringify(session).replaceAll('<', '\\u003c')
    writeFileSync(join(out, reviewer + '.html'), template.replace('"SESSION"', () => data))
  }
  const key = Object.fromEntries(tasks.map(({ id, decision, issue }) => [id, { decision, issue }]))
  writeFileSync(join(out, 'private-key.json'), JSON.stringify({ plan, key }, null, 2))
  return plan
}

const median = (values) => {
  const v = values.toSorted((a, b) => a - b)
  const middle = v.length >> 1
  return v.length ? (v.length % 2 ? v[middle] : (v[middle - 1] + v[middle]) / 2) : null
}

export function score({ plan, key }, responses) {
  const seen = new Set()
  const rows = responses.flatMap(({ reviewer, answers }) => {
    const assigned = plan.find((p) => p.reviewer === reviewer)
    assert(assigned && !seen.has(reviewer), 'unknown or repeated reviewer: ' + reviewer)
    seen.add(reviewer)
    assert.deepEqual(answers.map((a) => a.task), assigned.items.map((i) => i.task), 'incomplete session: ' + reviewer)
    return answers.map((a, i) => {
      assert(decisions.includes(a.decision) && Number.isFinite(a.seconds) && a.seconds >= 0, 'invalid answer')
      assert(Number.isInteger(a.confidence) && a.confidence >= 1 && a.confidence <= 5, 'invalid confidence')
      return { ...a, reviewer, format: assigned.items[i].format, correct: a.decision === key[a.task].decision }
    })
  })
  const summary = Object.fromEntries(
    formats.map((format) => {
      const group = rows.filter((r) => r.format === format)
      return [
        format,
        {
          answers: group.length,
          correct: group.filter((r) => r.correct).length,
          confidentWrong: group.filter((r) => !r.correct && r.confidence >= 4).length,
          medianSeconds: median(group.map((r) => r.seconds)),
        },
      ]
    }),
  )
  // Grade the written answers against the key before looking at the format.
  const grading = rows
    .map(({ task, intent, change, evidence, missing }) => ({ task, issue: key[task].issue, intent, change, evidence, missing }))
    .sort((a, b) => (a.task + a.missing).localeCompare(b.task + b.missing))
  return { reviewers: seen.size, expectedReviewers: plan.length, summary, grading }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, first, ...rest] = process.argv.slice(2)
  const json = (file) => JSON.parse(readFileSync(file))
  if (command === 'prepare' && rest.length === 1) {
    prepare(first, rest[0])
    console.log('Sessions written to ' + rest[0] + '. Keep private-key.json to yourself.')
  } else if (command === 'score' && rest.length) {
    console.log(JSON.stringify(score(json(join(first, 'private-key.json')), rest.map(json)), null, 2))
  } else throw Error('Usage: node study/study.mjs prepare STUDY.json OUT | score OUT RESPONSE.json...')
}
