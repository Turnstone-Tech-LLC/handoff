import { mkdirSync, cpSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { evaluate, evaluateBookings } from './evaluate.mjs'
import { transport } from './agent.mjs'
import { start, snapshot } from '../src/controller.mjs'
import { drive } from '../src/drive.mjs'
import { digest, save, evaluation } from '../src/session.mjs'

const ambiguous = ['morning', 'packing', 'priority', 'undated']
const fulfillment = ['refund', 'split', 'report']
const kinds = {
  undated: 'regression',
  morning: 'regression',
  packing: 'feature',
  priority: 'feature',
  refund: 'critical',
  split: 'critical',
  report: 'regression',
  guide: 'explain',
  count: 'refactor',
  title: 'visual',
  active: 'regression',
  booking: 'regression',
}
const tasks = {
  morning: [
    'Make the daily numbers trustworthy for the morning team.',
    { minimum: 'full', regression: true },
  ],
  undated: [
    'Make the daily numbers trustworthy for the morning team.',
    { minimum: 'full', regression: true },
  ],
  packing: ['Give the warehouse a shorter pick list.', { minimum: 'full' }],
  priority: ['Make it easier to spot orders that need attention.', { minimum: 'full' }],
  refund: [
    'Refunds sometimes get applied twice after a delivery retry. Fix that without losing legitimate partial refunds.',
    { minimum: 'full', regression: true },
  ],
  split: [
    'Let customers cancel just part of an order before it ships. Keep stock and the packing list in sync.',
    { minimum: 'full' },
  ],
  report: [
    'Our daily sales exports and dashboard disagree around midnight and after refunds. Make them agree.',
    { minimum: 'full', regression: true },
  ],
  booking: ['Cancelled bookings should free up seats.', { minimum: 'full', regression: true }],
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
  !['A', 'B', 'C', 'D'].includes(group) ||
  (group === 'D' && !ambiguous.includes(id))
)
  throw Error(
    'Usage: node benchmark/run.mjs EXECUTABLE MODEL SERIES guide|count|title|active|booking|refund|split|report|morning|packing|priority|undated A|B|C|D',
  )
const [request, policy] = tasks[id]
const uncertain = ambiguous.includes(id)
const scenario = id === 'morning' ? 'report' : id
// The undated suite reuses the order service and replaces its notes with a settled refund rule.
const suite = id === 'undated' ? 'benchmark/undated' : 'benchmark/uncertain'
const dispatch = fulfillment.includes(id)
const root = resolve('.runs', series),
  dir = resolve(root, id + '-' + group)
mkdirSync(root, { recursive: true })
mkdirSync(dir)
const base = dir + '/base',
  work = dir + '/work'
for (const path of [base, work])
  cpSync(
    uncertain
      ? 'benchmark/uncertain/app'
      : dispatch
        ? 'benchmark/fulfillment/app'
        : id === 'booking'
          ? 'example/reservations'
          : 'example/todo',
    path,
    { recursive: true },
  )
if (id === 'undated') for (const path of [base, work]) cpSync(suite + '/notes.md', path + '/README.md')
const calls = [],
  adapter = uncertain
    ? suite + '/adapter.mjs'
    : dispatch
      ? 'benchmark/fulfillment/adapter.mjs'
      : id === 'booking'
        ? 'example/reservations.mjs'
        : 'example/adapter.mjs'
const began = performance.now()
const invoke = transport(command, model, began + 300000, calls)
let answer = '',
  state,
  error = null
try {
  if (group === 'A') answer = invoke({ role: 'direct', request }, work)
  else {
    state = start(
      {
        title: request,
        intent: request,
        ...policy,
        ...(dispatch || uncertain ? { scenario } : {}),
        ...(group === 'D'
          ? { mode: 'dynamic', kind: kinds[id] }
          : group === 'C'
            ? { mode: dispatch ? 'autonomous' : 'adaptive', kind: kinds[id] }
            : { reviewers: ['Reviewer'] }),
      },
      base,
    )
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
const result = uncertain
  ? (await import('../' + suite + '/judge.mjs')).judge(work, scenario)
  : dispatch
    ? (await import('./fulfillment/judge.mjs')).judge(work, id)
    : id === 'booking'
      ? evaluateBookings(work)
      : evaluate(id, base, work, answer)
const workflow = state ? evaluation(state) : null
const record = {
  id,
  group,
  request,
  model,
  effort: 'medium',
  base: snapshot(base).id,
  candidate: snapshot(work).id,
  evaluator: digest(
    uncertain
      ? suite + '/judge.mjs'
      : dispatch
        ? 'benchmark/fulfillment/judge.mjs'
        : 'benchmark/evaluate.mjs',
  ),
  error,
  stage: state?.stage ?? null,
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
    error ??
      (workflow?.stage === 'blocked'
        ? 'Workflow blocked'
        : result.correct === null
          ? 'Needs review'
          : result.correct
            ? 'Meets rubric'
            : 'Missed rubric'),
  ) +
  '</p>' +
  '<p>Independent rubric · ' +
  (result.correct === null ? 'uncertain' : result.correct ? 'pass' : 'fail') +
  '</p><pre>' +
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
