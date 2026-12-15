import { readFileSync, unlinkSync, openSync, closeSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { trends } from './efficiency.mjs'
import { start, choose, record, challenge, decide, assertPinned, fingerprint } from './controller.mjs'
import { digest, save, verify } from './session.mjs'
import { drive } from './drive.mjs'

const [command, folder, arg, reason, sig] = process.argv.slice(2)
if (!folder) throw Error('See AGENTS.md for commands')
const path = (name) => join(folder, name),
  base = path('base'),
  work = path('work')
const json = (f) => JSON.parse(readFileSync(f, 'utf8'))
if (command === 'trends') {
  const files = process.argv.slice(3)
  console.log(JSON.stringify(trends(files.map(json)), null, 2))
  process.exit(0)
}
const lock = path('.lock')
closeSync(openSync(lock, 'wx'))
try {
  const file = path('run.json')
  const task = command === 'init' ? json(arg) : null
  if (task && process.env.REVIEW_PUBLIC_KEY)
    task.reviewerKey = fingerprint(readFileSync(process.env.REVIEW_PUBLIC_KEY))
  const s = task ? start(task, base) : json(file)
  switch (command) {
    case 'init':
      assert(!existsSync(file), 'run exists')
      s.adapter = digest(reason)
      break
    case 'next':
      console.log(
        JSON.stringify(
          {
            stage: s.stage,
            candidate: s.candidate,
            recommendation: s.recommendation,
            selection: s.selection,
            routing: s.routing,
            task: s.task,
            latest: s.events.at(-1),
          },
          null,
          2,
        ),
      )
      break
    case 'choose':
      assertPinned(s, base, work)
      choose(s, json(0))
      break
    case 'record':
      if (['review', 'eval', 'skeptic'].includes(s.stage)) assertPinned(s, base, work)
      record(s, arg, json(0))
      break
    case 'verify':
      assert.equal(s.stage, 'verify')
      await verify(s, folder, arg)
      break
    case 'drive':
      if (s.stage === 'intake') throw Error('Operator decision pending. Run next, then choose.')
      const { invoke } = await import(pathToFileURL(resolve(reason)).href)
      assert.equal(typeof invoke, 'function', 'transport must export invoke')
      await drive(s, folder, arg, invoke)
      break
    case 'refresh':
      break
    case 'challenge':
      assertPinned(s, base, work)
      process.stdout.write(challenge(s, arg, reason))
      break
    case 'decide':
      decide(s, base, work, readFileSync(process.env.REVIEW_PUBLIC_KEY), arg, reason, readFileSync(sig))
      break
    default:
      throw Error('unknown command')
  }
  if (!['next', 'challenge'].includes(command)) {
    save(folder, s)
    console.log(s.stage)
  }
} finally {
  unlinkSync(lock)
}
