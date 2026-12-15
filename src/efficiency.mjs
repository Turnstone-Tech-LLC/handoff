import assert from 'node:assert/strict'

// Count transport calls separately from accepted records. A panel can fail partway
// through, and manual records have no reliable invocation count or elapsed time.
function byRole(s) {
  const groups = new Map()
  function group(role, name = role) {
    const key = JSON.stringify([role, name])
    if (!groups.has(key)) groups.set(key, { role, name, calls: [], records: [] })
    return groups.get(key)
  }
  for (const c of s.calls ?? []) group(c.role, c.name ?? c.role).calls.push(c)
  for (const e of s.events) {
    if (e.source === 'intake' || e.source === 'controller' || e.infrastructure) continue
    if (e.votes) {
      for (const vote of e.votes) group('review', vote.name).records.push(vote)
    } else if (['plan', 'skeptic', 'build', 'eval'].includes(e.stage)) group(e.stage).records.push(e)
  }
  return Array.from(groups.values(), ({ role, name, calls, records }) => ({
    role,
    name,
    ...usage(calls, records.length),
    contribution: contribution(role, records),
  }))
}

function usage(calls, records) {
  const measured = calls.length > 0 && calls.filter((c) => c.ok !== false).length >= records
  const total = (key) =>
    measured && calls.every((c) => Number.isFinite(c[key]) && c[key] >= 0)
      ? calls.reduce((n, c) => n + c[key], 0)
      : null
  return {
    calls: measured ? calls.length : null,
    failed:
      measured && calls.every((c) => typeof c.ok === 'boolean') ? calls.filter((c) => !c.ok).length : null,
    ms: total('ms'),
    input: total('input'),
    output: total('output'),
    cached: total('cached'),
  }
}

function contribution(role, records) {
  if (!records.length) return 'No completed record.'
  const objections = records.filter((r) => !r.accept).length
  switch (role) {
    case 'plan':
      return 'Proposed tiers · ' + records.map((r) => r.recommended).join(', ')
    case 'skeptic':
      return 'Scope objections · ' + objections + ' of ' + records.length
    case 'build':
      return 'Submissions · ' + records.length
    case 'review':
      return 'Objections · ' + objections + ' of ' + records.length
    case 'eval':
      return 'Verification fit · ' + records.at(-1).fit
  }
}

const experiments = {
  missing: 'Replay the unfinished checks in isolation and compare the evidence before changing the floor.',
  gap: 'Add a probe for the reported gap and see whether an incorrect candidate fails.',
  infrastructure: 'Preflight the failed step on a fresh copy and track blocked runs.',
  dissent: 'Turn an objection into a failing example and compare the next panel’s votes.',
  override: 'Revisit the signed exception with an independent reviewer and check the eventual outcome.',
  adjustment: 'Compare the original and adjusted routes on matched tasks with the same mandatory checks.',
  escalation: 'Add the changed paths to intake and check whether the higher floor is predicted earlier.',
  retry: 'Send the failed assertion or objection with a targeted repair request and compare retry counts.',
  unchanged: 'Require a concrete change or a blocker after rejection and count repeated submissions.',
  baseline:
    'Test reuse of deterministic baseline evidence with identical inputs, adapter and runtime. Compare against fresh probes.',
  overhead:
    'On matched low-risk tasks, compare preset criteria with separate planning. Track missed defects and human review time.',
  heavy:
    'Compare the selected tier with the minimum permitted tier on matched cases and check for missed defects.',
  usage: 'Capture per-call timing and token counts, including failures, before comparing routes.',
}

export function efficiency(s) {
  const roles = byRole(s)
  const totals = usage(roles.every((r) => r.calls !== null) ? (s.calls ?? []) : [], 0)
  const build = roles.find((r) => r.role === 'build')
  const overheadPct =
    totals.ms > 0 && build?.ms != null ? Math.round((100 * (totals.ms - build.ms)) / totals.ms) : null
  const findings = []
  const add = (code, observation) => findings.push({ code, observation, experiment: experiments[code] })
  const gates = s.events.filter((e) => e.stage === 'verify')
  const evidence = gates.flatMap((e) => e.evidence ?? [])
  const baseline = evidence.filter(
    (e) => e.key === 'regression' && e.source === s.base && e.expected === false,
  )
  const objections = s.events.flatMap((e) => e.votes ?? []).filter((v) => !v.accept)
  const fit = s.events.find((e) => e.fit)?.fit
  const retries = Math.max(0, (s.plans ?? 0) - 1) + Math.max(0, (s.attempts ?? 0) - 1)
  const unchanged = gates.filter((e) => e.pass === false && e.builds === 0 && e.reason)
  const last = s.events.at(-1)
  const finalGate = gates.findLast((g) => g.attempt === s.attempts)
  const tier = finalGate?.level ?? s.raised ?? s.level
  if (last?.infrastructure) add('infrastructure', 'Execution stopped during ' + last.stage + '.')
  if (
    s.stage === 'blocked' &&
    s.attempts &&
    tier !== 'none' &&
    (finalGate?.pass == null || !finalGate.evidence?.length)
  )
    add('missing', 'The final submission has no completed verification for the required tier.')
  if (fit === 'too-light') add('gap', 'The evaluator identified insufficient verification.')
  if (objections.length) add('dissent', 'Reviewer objections across all attempts · ' + objections.length)
  if (s.events.some((e) => e.stage === 'human' && e.action === 'override'))
    add('override', 'A human signed an override despite dissent.')
  if (s.routing?.some((r) => r.action === 'adjust'))
    add(
      'adjustment',
      'The operator adjusted the proposed route. ' +
        `Recommended calls: ${s.recommendation?.calls ?? 'unknown'}. ` +
        `Selected calls: ${s.selection?.calls ?? 'unknown'}. ` +
        `Measured calls: ${totals.calls ?? 'unknown'}. Current stage: ${s.stage}.`,
    )
  if (gates.some((g) => g.raised)) add('escalation', 'Actual changes required a higher verification tier.')
  if (unchanged.length) add('unchanged', 'Empty or repeated submissions · ' + unchanged.length)
  if (retries) add('retry', 'Additional plan or implementation attempts · ' + retries)
  if (baseline.length > 1) add('baseline', 'Regression probes on the same original · ' + baseline.length)
  if (fit === 'too-heavy') add('heavy', 'The evaluator reported excess verification.')
  if (overheadPct > 50)
    add('overhead', overheadPct + '% of recorded call time went to roles outside implementation.')
  if (roles.length && [totals.ms, totals.input, totals.output].includes(null))
    add('usage', 'Timing or token counts are incomplete.')
  return { ...totals, overheadPct, roles, findings }
}

// One observation per run and signal. Never derive policy edits from the sample.
export function trends(evals) {
  const ids = new Set()
  const counts = new Map()
  let blocked = 0,
    analyzed = 0
  for (const e of evals) {
    assert(e.run && !ids.has(e.run), 'unique run IDs required')
    assert(['human', 'approved', 'rejected', 'blocked'].includes(e.stage), 'unfinished run')
    ids.add(e.run)
    if (e.stage === 'blocked') blocked++
    if (!e.efficiency) continue
    analyzed++
    for (const code of new Set(e.efficiency.findings.map((f) => f.code))) {
      if (Object.hasOwn(experiments, code)) counts.set(code, (counts.get(code) ?? 0) + 1)
    }
  }
  return {
    runs: ids.size,
    blocked,
    analyzed,
    experiments: Object.keys(experiments)
      .filter((code) => counts.has(code))
      .map((code) => ({
        code,
        runs: counts.get(code),
        observation: counts.get(code) + ' of ' + analyzed + ' analyzed runs flagged ' + code + '.',
        experiment: experiments[code],
      })),
  }
}
