import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { metrics, check, fail } from './controller.mjs'
import { efficiency } from './efficiency.mjs'
import { render } from './report.mjs'

export function digest(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

export async function verify(s, dir, adapter) {
  try {
    assert.equal(digest(adapter), s.adapter, 'adapter changed')
    const module = await import(pathToFileURL(resolve(adapter)).href)
    check(s, join(dir, 'base'), join(dir, 'work'), module)
  } catch (err) {
    fail(s, err.message)
  }
}

export function evaluation(s) {
  const last = s.events.at(-1)
  const blocked = s.stage === 'blocked'
  const assessment =
    s.events.find((e) => e.fit) ??
    (blocked
      ? {
          fit: 'unknown',
          gap:
            last?.error ??
            last?.reason ??
            last?.note ??
            s.routing?.at(-1)?.reason ??
            'Verification exhausted',
          next: last?.infrastructure
            ? 'Repair the environment and start a new run.'
            : 'Inspect rejected proposals and unmet assertions before changing policy.',
        }
      : null)
  return {
    run: s.id,
    base: s.base,
    candidate: s.candidate ?? null,
    stage: s.stage,
    adapter: s.adapter,
    ...metrics(s),
    recommendation: s.recommendation,
    selection: s.selection,
    routing: s.routing,
    invocations: s.calls ?? null,
    efficiency: efficiency(s),
    assessment,
    verification: s.events.filter((e) => e.evidence),
    failures: s.events.filter(
      (e) =>
        e.error ||
        e.pass === false ||
        e.accept === false ||
        (e.votes && e.votes.filter((v) => v.accept).length <= e.votes.length / 2),
    ),
    dissent: s.events.flatMap((e) =>
      (e.votes ?? [])
        .filter((v) => !v.accept)
        .map((v) => ({ ...v, candidate: e.candidate, attempt: e.attempt })),
    ),
    decisions: s.events.filter((e) => e.action),
    policyChanges: [],
  }
}

export function save(dir, s) {
  const publish = (name, value) => {
    const dest = join(dir, name)
    writeFileSync(dest + '.tmp', value)
    renameSync(dest + '.tmp', dest)
  }
  publish('run.json', JSON.stringify(s, null, 2))
  publish('eval.json', JSON.stringify(evaluation(s), null, 2))
  publish('review.html', render(s))
}
