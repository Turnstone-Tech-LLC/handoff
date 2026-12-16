import assert from 'node:assert/strict'

export const tiers = Object.freeze(['none', 'test-only', 'light', 'full'])
export const highest = (...levels) => tiers[Math.max(...levels.map((level) => tiers.indexOf(level)))]
const efforts = ['low', 'medium', 'high']
const defaults = {
  explain: ['none', 'low', 'An unchanged explanation needs no build.'],
  refactor: ['test-only', 'low', 'Test that the refactor preserves behavior.'],
  feature: ['light', 'medium', 'Check the new behavior and existing functionality.'],
  visual: ['light', 'medium', 'Smoke check the visible change alongside tests.'],
  regression: ['full', 'medium', 'Reproduce the symptom on the base and check the fix.'],
  architecture: ['full', 'high', 'Challenge the design and its wider impact before implementation.'],
  critical: ['full', 'high', 'Challenge failure modes and require full verification.'],
}

// Estimates cover a clean first pass. Actual changes can add checks and roles.
export function recommend(task, adjustments = {}) {
  assert(['guided', 'adaptive', 'autonomous', 'dynamic'].includes(task.mode), 'invalid mode')
  assert(typeof task.kind === 'string' && Object.hasOwn(defaults, task.kind), 'invalid kind')
  if (task.kind === 'regression') assert(task.regression, 'regression requires regression: true')
  if (task.allowAnswer) assert(task.kind === 'explain', 'answers require explain')
  if (task.allowKeep) assert(task.kind === 'refactor', 'keep requires refactor')
  if ('models' in task) {
    assert(task.models && !Array.isArray(task.models) && typeof task.models === 'object', 'invalid models')
    for (const [key, name] of Object.entries(task.models))
      assert(efforts.includes(key) && typeof name === 'string' && name.trim(), 'invalid model alias')
  }
  const planned = ['architecture', 'critical'].includes(task.kind)
  const [minimum, effortFloor, reason] = defaults[task.regression && !planned ? 'regression' : task.kind]
  const floor = highest(minimum, task.minimum)
  const { level = floor, effort = effortFloor, skeptic = planned } = adjustments
  assert(tiers.includes(level) && highest(level, floor) === level, 'below verification floor')
  assert(efforts.indexOf(effort) >= efforts.indexOf(effortFloor), 'below effort floor')
  assert(typeof skeptic === 'boolean' && (skeptic || !planned), 'skeptic required')
  const conditional = task.mode === 'dynamic' && !planned && !skeptic && !task.allowAnswer && level !== 'none'
  const reviewRequired =
    !!task.reviewers || !!task.reviewerKey || (!conditional && (!task.allowAnswer || level !== 'none'))
  const { review = reviewRequired } = adjustments
  assert(typeof review === 'boolean' && (review || !reviewRequired), 'review required')

  const roles = []
  const reasons = [reason]
  if (planned && task.regression) reasons.push(defaults.regression[2])
  if (floor !== minimum) reasons.push('The requested minimum raises verification to ' + floor + '.')
  if (planned) roles.push('plan')
  if (skeptic) roles.push('skeptic')
  roles.push('build')
  if (review) {
    roles.push(...Array(task.reviewers?.length ?? 1).fill('review'))
    reasons.push('Keep independent review for changes, requested reviewers and signed decisions.')
  } else if (conditional)
    reasons.push('Skip review only if the adapter clears the scope and all checks pass on the first attempt.')
  else reasons.push('Any edit restores independent review.')
  if (planned) roles.push('eval')
  return {
    effort,
    model: task.models?.[effort] ?? null,
    level,
    roles,
    calls: roles.length,
    builds: level === 'none' ? 0 : task.regression ? 2 : 1,
    reasons,
  }
}
