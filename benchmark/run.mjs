import { mkdirSync, cpSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { evaluate } from './evaluate.mjs'
import { transport } from './agent.mjs'
import { start, snapshot } from '../src/controller.mjs'
import { drive } from '../src/drive.mjs'
import { digest, save, evaluation } from '../src/session.mjs'

const tasks = {
  guide: ['Explain how the filters work.', { minimum: 'none', allowAnswer: true }],
  count: ['Simplify how we count remaining tasks.', { minimum: 'test-only' }],
  title: ['Rename Today to Studio tasks.', { minimum: 'light', expectedLabel: 'Studio tasks' }],
  active: ["Completed tasks shouldn't show up under Active.", { minimum: 'full', regression: true }],
}
const [command, model, series, id, group] = process.argv.slice(2)
if (
  !command ||
  !model ||
  !/^[-\w]+$/.test(series) ||
  !Object.hasOwn(tasks, id) ||
  !['A', 'B'].includes(group)
)
  throw Error('Usage: node benchmark/run.mjs EXECUTABLE MODEL SERIES guide|count|title|active A|B')
const [request, policy] = tasks[id]
const root = resolve('.runs', series),
  dir = resolve(root, id + '-' + group)
mkdirSync(root, { recursive: true })
mkdirSync(dir)
const base = dir + '/base',
  work = dir + '/work'
for (const path of [base, work]) cpSync('example/todo', path, { recursive: true })
const calls = [],
  adapter = 'example/adapter.mjs'
const began = performance.now()
const invoke = transport(command, model, began + 300000, calls)
let answer = '',
  state,
  error = null
try {
  if (group === 'A') answer = invoke({ role: 'direct', request }, work)
  else {
    state = start({ title: request, intent: request, ...policy, reviewers: ['Reviewer'] }, base)
    state.adapter = digest(adapter)
    save(dir, state)
    await drive(state, dir, adapter, invoke)
    answer = state.events.findLast((e) => e.stage === 'build')?.note ?? ''
    error = state.events.at(-1)?.error ?? null
  }
} catch (e) {
  error = e.message
}
const wallMs = Math.round(performance.now() - began)
const sum = (k) =>
  calls.length && calls.every((c) => Number.isFinite(c[k])) ? calls.reduce((v, c) => v + c[k], 0) : null
const result = evaluate(id, base, work, answer)
const workflow = state ? evaluation(state) : null
const record = {
  id,
  group,
  request,
  model,
  effort: 'medium',
  base: snapshot(base).id,
  candidate: snapshot(work).id,
  evaluator: digest('benchmark/evaluate.mjs'),
  error,
  wallMs,
  agentMs: sum('ms'),
  input: sum('input'),
  cached: sum('cached'),
  output: sum('output'),
  calls,
  answer,
  workflow,
  result,
  agentBuilds: null,
  redundantBuilds: null,
  humanInterventions: null,
  retries: workflow?.retries ?? null,
}
writeFileSync(dir + '/result.json', JSON.stringify(record, null, 2))
const escape = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const page =
  '<!DOCTYPE html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Independent evaluation</title><style>body{font:17px/1.55 system-ui;margin:6% auto;padding:1rem;max-width:42rem;color:#203338}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>' +
  '<h1>' +
  escape(request) +
  '</h1><p>' +
  escape(
    error ?? (result.correct === null ? 'Needs review' : result.correct ? 'Meets rubric' : 'Missed rubric'),
  ) +
  '</p>' +
  '<pre>' +
  escape(answer) +
  '</pre>' +
  result.checks
    .map(
      (c) =>
        '<p><b>' +
        escape(c.name) +
        ' · ' +
        (c.pass === null ? 'unknown' : c.pass ? 'met' : 'miss') +
        '</b><br>' +
        escape(c.detail) +
        '</p>',
    )
    .join('') +
  '<p>' +
  escape(result.risks.join(' ')) +
  '</p><p>' +
  wallMs +
  ' ms · ' +
  calls.length +
  ' calls</p>' +
  (workflow ? '<a href="review.html">Workflow review</a>' : '')
writeFileSync(dir + '/assessment.html', page)
console.log({
  id,
  group,
  error,
  stage: state?.stage,
  correct: result.correct,
  wallMs,
  input: record.input,
  output: record.output,
})
if (error) process.exitCode = 1
