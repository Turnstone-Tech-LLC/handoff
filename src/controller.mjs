import { createHash, createPublicKey, verify, randomUUID } from 'node:crypto'
import { readFileSync as read, readdirSync, lstatSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { tiers, highest, recommend } from './policy.mjs'

import { efficiency } from './efficiency.mjs'

export { tiers }
const hash = (x) => createHash('sha256').update(x).digest('hex')
function required(...values) {
  for (const v of values) assert(typeof v === 'string' && v.trim(), 'missing text')
}
function immutable(data) {
  // Clone before freezing so adapters can't change a shared model through aliases.
  function freeze(x) {
    if (!x || typeof x !== 'object' || Object.isFrozen(x)) return x
    assert(Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype, 'plain data required')
    Object.freeze(x)
    for (const value of Object.values(x)) freeze(value)
    return x
  }
  return freeze(structuredClone(data))
}
function roster(names) {
  assert(Array.isArray(names) && names.length, 'reviewers required')
  for (const name of names) {
    required(name)
    assert.equal(name, name.trim(), 'trim reviewer names')
  }
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, names.length, 'duplicate reviewer')
  return [...names].sort()
}
export function fingerprint(key) {
  const pub = key?.type === 'public' ? key : createPublicKey(key)
  assert.equal(pub.asymmetricKeyType, 'ed25519', 'Ed25519 public key required')
  return hash(pub.export({ type: 'spki', format: 'der' }))
}
export function snapshot(dir) {
  const files = {}
  function walk(path) {
    for (const name of readdirSync(join(dir, path)).sort()) {
      const key = join(path, name),
        file = join(dir, key),
        stat = lstatSync(file)
      assert(!stat.isSymbolicLink(), 'no symlinks')
      if (stat.isDirectory()) walk(key)
      else {
        assert(stat.isFile() && stat.size < 500000, 'small text files only')
        const data = read(file)
        assert(!data.includes(0) && Buffer.from(data.toString()).equals(data), 'UTF-8 only')
        Object.defineProperty(files, key, { value: data.toString(), enumerable: true })
      }
    }
  }
  walk('')
  return { id: hash(JSON.stringify(files)), files }
}
export function start(task, base) {
  required(task.title, task.intent)
  assert(tiers.includes(task.minimum))
  for (const flag of ['regression', 'allowAnswer', 'allowKeep']) {
    if (flag in task) assert.equal(typeof task[flag], 'boolean')
  }
  if ('presetCriteria' in task) {
    required(task.presetCriteria)
    assert(['none', 'test-only'].includes(task.minimum) && !task.regression, 'preset requires low risk')
  }
  if (task.allowAnswer) assert(task.minimum === 'none' && !task.regression, 'answer requires none')
  if (task.allowKeep) assert.equal(task.kind, 'refactor', 'keep requires refactor')
  if ('expectedLabel' in task) required(task.expectedLabel)
  if ('reviewerKey' in task) assert.match(task.reviewerKey, /^[a-f0-9]{64}$/)
  const reviewers = 'reviewers' in task ? roster(task.reviewers) : undefined
  const state = {
    id: randomUUID(),
    task: immutable(task),
    reviewers,
    base: snapshot(base).id,
    stage: 'plan',
    events: [],
    plans: 0,
    attempts: 0,
    started: Date.now(),
  }
  if ('mode' in task || 'kind' in task) {
    state.recommendation = recommend(task)
    state.selection = null
    state.routing = []
    state.stage = 'intake'
    if (
      task.mode === 'autonomous' ||
      (['adaptive', 'dynamic'].includes(task.mode) && !state.recommendation.roles.includes('plan'))
    )
      route(state, { action: 'accept', reason: 'Within ' + task.mode + ' policy.' }, 'policy')
  } else if (task.presetCriteria) {
    record(state, 'plan', {
      level: task.minimum,
      criteria: task.presetCriteria,
      note: 'Criteria supplied at intake.',
      tokens: 0,
    })
    state.events[0].source = 'intake'
  }
  return state
}

export function choose(s, decision) {
  route(s, decision, 'operator')
}
function route(s, { action, reason, ...options }, by) {
  assert.equal(s.stage, 'intake')
  required(reason)
  assert(['accept', 'adjust', 'discuss', 'stop'].includes(action), 'invalid intake action')
  const keys = Object.keys(options)
  assert(
    keys.every((k) => ['level', 'effort', 'skeptic', 'review'].includes(k)),
    'unknown adjustment',
  )
  assert.equal(keys.length > 0, action === 'adjust', 'only adjust requires options')
  const entry = { by, action, reason, at: Date.now() }
  if (action === 'stop' || action === 'discuss') {
    s.routing.push(entry)
    if (action === 'stop') move(s, 'blocked', { reason })
    return
  }
  const selection = recommend(s.task, options)
  if (action === 'adjust') {
    assert.notDeepEqual(selection, s.recommendation, 'adjustment has no effect')
    selection.reasons.push(reason)
  }
  s.routing.push({ ...entry, selection })
  s.selection = selection
  s.stage = 'plan'
  if (selection.roles.includes('plan')) return
  s.plans++
  s.level = selection.level
  move(s, selection.roles.includes('skeptic') ? 'skeptic' : 'build', {
    source: 'controller',
    criteria: s.task.presetCriteria ?? s.task.intent,
    note: 'Use the supplied request and criteria.',
    recommended: s.recommendation.level,
    effective: s.level,
    tokens: 0,
  })
}

function move(s, to, data) {
  const now = Date.now()
  s.events.push({
    stage: s.stage,
    attempt: s.attempts,
    candidate: s.candidate,
    at: now,
    ms: now - (s.events.at(-1)?.at ?? s.started),
    ...data,
  })
  s.stage = to
}
export function fail(s, message) {
  required(message)
  assert(!['blocked', 'approved', 'rejected'].includes(s.stage), 'terminal run')
  move(s, 'blocked', { error: message, infrastructure: true, diff: s.diff })
}
function retry(s) {
  return s.attempts >= 3 ? 'blocked' : 'build'
}
export function record(s, role, d) {
  assert.equal(s.stage, role)
  assert(!('human' in d || 'override' in d || 'by' in d), 'reserved decision')
  const tokens = d.tokens ?? null
  assert(tokens === null || (Number.isSafeInteger(tokens) && tokens >= 0))
  required(d.note)
  const event = { note: d.note, tokens }
  switch (role) {
    case 'plan':
      required(d.criteria, d.level)
      assert(tiers.includes(d.level))
      s.level = highest(d.level, s.selection?.level ?? s.task.minimum, s.task.regression ? 'full' : 'none')
      s.plans++
      move(s, s.level === 'none' && s.plans === 1 ? 'build' : 'skeptic', {
        ...event,
        criteria:
          (s.selection || s.events[0]?.source === 'intake') &&
          s.task.presetCriteria &&
          !d.criteria.includes(s.task.presetCriteria)
            ? s.task.presetCriteria + '\n' + d.criteria
            : d.criteria,
        recommended: d.level,
        effective: s.level,
      })
      break
    case 'skeptic':
      assert.equal(typeof d.accept, 'boolean')
      if (s.raised) {
        move(s, d.accept ? 'verify' : retry(s), { ...event, accept: d.accept, level: s.raised })
        if (!d.accept) delete s.raised
        break
      }
      move(s, d.accept ? 'build' : s.plans >= 3 ? 'blocked' : 'plan', { ...event, accept: d.accept })
      break
    case 'build':
      if (!s.task.allowAnswer || s.level !== 'none') required(d.cause, d.focus)
      if ('keep' in d) {
        assert.equal(typeof d.keep, 'boolean')
        assert(!d.keep || s.task.allowKeep, 'keep not allowed for this task')
      }
      s.attempts++
      delete s.candidate
      delete s.diff
      move(s, 'verify', { ...event, cause: d.cause, focus: d.focus, ...(d.keep ? { keep: true } : {}) })
      break
    case 'review':
      assert.equal(d.candidate, s.candidate)
      if (s.events.at(-1).answer || s.events.at(-1).keep)
        assert.equal(d.attempt, s.attempts, 'answer attempt changed')
      assert(Array.isArray(d.votes) && d.votes.length)
      const votes = d.votes.map(({ name, accept, why }) => {
        required(name, why)
        assert.equal(typeof accept, 'boolean')
        return { name, accept, why }
      })
      const names = roster(votes.map((v) => v.name))
      s.reviewers ??= names
      assert.deepEqual(names, s.reviewers, 'reviewer roster changed')
      move(s, votes.filter((v) => v.accept).length > votes.length / 2 ? 'eval' : retry(s), {
        ...event,
        votes,
        candidate: s.candidate,
      })
      // Leave fit unknown when a first-pass review needs no separate evaluation.
      if (
        s.stage === 'eval' &&
        (s.selection
          ? (s.selection.roles.includes('review') || (s.task.mode === 'dynamic' && !s.task.allowAnswer)) &&
            !s.selection.roles.includes('eval')
          : s.events[0]?.source === 'intake' && s.events[0].criteria === s.task.presetCriteria) &&
        s.plans === 1 &&
        s.attempts === 1 &&
        votes.every((v) => v.accept) &&
        s.events.at(-2).level === (s.selection?.level ?? s.task.minimum)
      ) {
        move(s, 'human', {
          source: 'controller',
          fit: 'unknown',
          note: 'Reviewers unanimously supported the proposal on the first attempt. No separate evaluator ran.',
          gap: 'Verification fit was not independently assessed.',
          next: 'Review the result against the supplied criteria.',
        })
      }
      break
    case 'eval':
      assert(['appropriate', 'too-light', 'too-heavy', 'unknown'].includes(d.fit))
      required(d.gap, d.next)
      move(s, 'human', { ...event, fit: d.fit, gap: d.gap, next: d.next })
      break
    default:
      throw Error('not an agent stage')
  }
}
export function assertPinned(s, base, work) {
  assert.equal(snapshot(base).id, s.base, 'base changed')
  if (s.candidate) assert.equal(snapshot(work).id, s.candidate, 'candidate changed')
}
export function check(s, base, work, adapter) {
  assert.equal(s.stage, 'verify')
  const a = snapshot(base),
    b = snapshot(work)
  assert.equal(a.id, s.base, 'base changed')
  if (s.candidate) assert.equal(b.id, s.candidate, 'candidate changed')
  const unchanged = b.id === a.id
  const submission = s.events.findLast((e) => e.stage === 'build')
  const keep = unchanged && submission.keep === true
  const answer = unchanged && !keep
  const reject = (reason) =>
    move(s, retry(s), { level: s.level, pass: false, builds: 0, evidence: [], reason })
  if (submission.keep && !unchanged)
    return reject('A recommendation to keep the code must leave every file unchanged.')
  if (answer && !(s.task.allowAnswer && s.level === 'none'))
    return reject(
      'No change submitted. Address the request or explain a blocker.' +
        (s.task.allowKeep ? ' Set keep to true to recommend leaving the code as it is.' : ''),
    )
  s.candidate = b.id
  if (unchanged) s.diff = ''
  else {
    const cwd = resolve(work, '..')
    assert(
      resolve(base) === join(cwd, 'base') && resolve(work) === join(cwd, 'work'),
      'expected sibling base and work',
    )
    const diff = spawnSync(
      'git',
      ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--', 'base', 'work'],
      { cwd, encoding: 'utf8' },
    )
    assert(!diff.error && diff.status === 1 && diff.stdout, 'cannot produce diff')
    s.diff = diff.stdout
  }
  const changed = [...new Set([...Object.keys(a.files), ...Object.keys(b.files)])].filter(
    (k) => !Object.hasOwn(a.files, k) || !Object.hasOwn(b.files, k) || a.files[k] !== b.files[k],
  )
  const floor = unchanged ? 'none' : adapter.minimum(Object.freeze(changed))
  assert(tiers.includes(floor))
  const level = highest(floor, s.level, changed.every((k) => /\.md$/i.test(k)) ? 'none' : 'test-only')
  const gate = { level, diff: s.diff, answer, ...(keep ? { keep } : {}) }
  if (unchanged) gate.response = submission.note
  assertPinned(s, base, work)
  if (
    s.events.some(
      (e) =>
        e.stage === 'verify' &&
        e.attempt !== s.attempts &&
        e.candidate === b.id &&
        e.response === gate.response,
    )
  ) {
    move(s, retry(s), {
      ...gate,
      pass: false,
      builds: 0,
      evidence: [],
      reason: 'Candidate unchanged from a prior attempt',
    })
    return
  }
  // Nothing changed, so there is nothing to probe. The recommendation itself always needs a reviewer.
  if (keep) {
    if (s.task.mode === 'dynamic')
      Object.assign(gate, { reviewReason: 'Keeping the code as it is needs independent review.', route: 'review' })
    move(s, 'review', { ...gate, pass: true, builds: 0, evidence: [] })
    return
  }
  if (s.raised) assert.equal(s.raised, level, 'risk floor changed')
  else if (level !== s.level) {
    s.raised = level
    move(s, 'skeptic', { ...gate, raised: true })
    return
  }
  const evidence = [],
    cache = new Map(),
    task = immutable(s.task)
  function build(x) {
    if (!cache.has(x.id)) cache.set(x.id, immutable(adapter.build(Object.freeze(x.files))))
    return cache.get(x.id)
  }
  function probe(x, key, want = true) {
    const result = adapter[key](build(x), task)
    assert.equal(typeof result.ok, 'boolean')
    required(result.detail)
    const artifact = {
      source: x.id,
      key,
      observed: result.ok,
      expected: want,
      detail: result.detail,
      view: immutable(result.view ?? null),
    }
    if (!want) artifact.reproduced = result.reproduced === true
    const pass = result.ok === want && (want || artifact.reproduced)
    evidence.push({ ...artifact, ref: hash(JSON.stringify(artifact)), pass })
  }
  let verifiedOnly = false
  try {
    if (level !== 'none') probe(b, 'test')
    if (['light', 'full'].includes(level)) probe(b, 'smoke')
    if (level === 'full') {
      if (task.regression) {
        probe(a, 'regression', false)
        probe(b, 'regression')
      } else probe(b, 'acceptance')
    }
    if (s.task.mode === 'dynamic' && evidence.every((x) => x.pass) && !answer) {
      let reason
      if (s.selection.roles.includes('review') || s.task.allowAnswer)
        reason = 'Independent review required at intake or after editing an answer.'
      else if (s.attempts !== 1 || s.plans !== 1) reason = 'Review required after rework.'
      else if (level !== s.selection.level || s.events.some((e) => e.raised))
        reason = 'Review required after risk escalation.'
      else if (!evidence.length || typeof adapter.reviewReason !== 'function')
        reason = 'No trusted scope clearance.'
      else {
        reason = adapter.reviewReason(Object.freeze(changed), task, Object.freeze(b.files))
        if (reason !== null) required(reason)
        verifiedOnly = reason === null
      }
      assertPinned(s, base, work)
      gate.reviewReason = reason ?? 'Trusted scope cleared and all first-pass checks passed.'
      gate.route = verifiedOnly ? 'human' : 'review'
    } else assertPinned(s, base, work)
  } catch (error) {
    move(s, 'blocked', {
      ...gate,
      error: error.message || 'Probe interrupted',
      infrastructure: true,
      builds: cache.size,
      evidence,
    })
    return
  }
  delete s.raised
  const pass = evidence.every((x) => x.pass)
  const directAnswer =
    answer && s.selection && !s.selection.roles.includes('review') && s.plans === 1 && s.attempts === 1
  const next = directAnswer || verifiedOnly ? 'eval' : 'review'
  move(s, pass ? next : retry(s), { ...gate, pass, builds: cache.size, evidence })
  if ((directAnswer || verifiedOnly) && pass) {
    move(s, 'human', {
      source: 'controller',
      fit: 'unknown',
      note: verifiedOnly ? gate.reviewReason : 'An unchanged answer went directly to the reader.',
      gap: verifiedOnly
        ? 'Deterministic checks only. No independent reviewer assessed this change.'
        : 'No independent reviewer or evaluator checked the answer.',
      next: verifiedOnly
        ? 'Compare the diff and evidence with the request before accepting the change.'
        : 'Compare the explanation with the original request and source.',
    })
  }
}
export function metrics(s) {
  const checks = s.events.filter((e) => e.evidence),
    agents = s.events.filter((e) => 'tokens' in e)
  const usage = s.calls?.length ? efficiency(s) : null
  return {
    builds: checks.reduce((n, e) => n + e.builds, 0),
    checks: checks.flatMap((e) => e.evidence).length,
    retries: Math.max(0, s.plans - 1) + Math.max(0, s.attempts - 1),
    ms: (s.events.at(-1)?.at ?? s.started) - s.started,
    tokens: usage
      ? usage.input == null || usage.output == null
        ? null
        : usage.input + usage.output
      : agents.length && agents.every((e) => e.tokens !== null)
        ? agents.reduce((n, e) => n + e.tokens, 0)
        : null,
  }
}
export function challenge(s, action, reason) {
  assert.equal(s.stage, 'human')
  assert(['approve', 'reject', 'override'].includes(action))
  required(reason)
  assert(s.task.reviewerKey, 'reviewerKey must be pinned at init')
  const current = (e) => e.attempt === s.attempts && e.candidate === s.candidate
  const review = s.events.findLast((e) => current(e) && e.votes)
  const gate = s.events.findLast((e) => current(e) && e.pass)
  assert(gate && review, 'missing verification or review')
  const dissent = review.votes.some((v) => !v.accept)
  assert(action === 'reject' || action === (dissent ? 'override' : 'approve'), 'acknowledge minority view')
  return Buffer.from(
    JSON.stringify({
      run: s.id,
      candidate: s.candidate,
      answer: gate.response,
      record: hash(JSON.stringify(s)),
      action,
      reason,
    }),
  )
}
export function decide(s, base, work, publicKey, action, reason, signature) {
  assertPinned(s, base, work)
  assert.equal(fingerprint(publicKey), s.task.reviewerKey, 'untrusted reviewer key')
  const msg = challenge(s, action, reason)
  assert(verify(null, msg, publicKey, signature), 'bad signature')
  move(s, action === 'reject' ? 'rejected' : 'approved', {
    action,
    reason,
    signature: signature.toString('base64'),
    payload: msg.toString(),
  })
}
