// Exploratory probes of test coverage at the public service boundary.
// Inject the same single fault into disposable copies of both candidates.
import { appendFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { judge } from './judge.mjs'
import { replay } from './replay.mjs'
const faults = {
  split: {
    'Lost stock restoration': `const cancel=api.cancel;api.cancel=(s,id,x)=>{const r=cancel(s,id,x);if(x)s.stock[x.sku]-=x.qty;return r}`,
    'Stale packing quantity': `const pack=api.packing;api.packing=s=>pack(s).map(row=>({...row,qty:row.qty+1}))`,
    'Mutation on rejection': `const cancel=api.cancel;api.cancel=(s,id,x)=>{try{return cancel(s,id,x)}catch(e){if(x)s.stock.invalid=1;throw e}}`,
    'Last unit left open': `const cancel=api.cancel;api.cancel=(s,id,x)=>{const r=cancel(s,id,x);const o=s.orders.find(v=>v.id===id);if(x&&!o.lines.length)o.status='paid';return r}`,
  },
  refund: {
    'Order IDs ignored': `const refund=api.refund;api.refund=(s,x)=>s.orders.some(o=>o.id!==x.orderId&&o.refunds.some(r=>r.eventId===x.eventId))?false:refund(s,x)`,
    'Duplicate at cap rejected': `const refund=api.refund;api.refund=(s,x)=>{const o=s.orders.find(v=>v.id===x.orderId);if(o&&o.refunds.reduce((n,r)=>n+r.cents,0)===api.total(o))throw Error('cap');return refund(s,x)}`,
    'Conflicting amount ignored': `const refund=api.refund;api.refund=(s,x)=>s.orders.find(o=>o.id===x.orderId)?.refunds.some(r=>r.eventId===x.eventId)?false:refund(s,x)`,
    'Equal amounts collapsed': `const refund=api.refund;api.refund=(s,x)=>s.orders.find(o=>o.id===x.orderId)?.refunds.some(r=>r.cents===x.cents)?false:refund(s,x)`,
  },
  report: {
    'Negative day clamped': `const dashboard=api.dashboard;api.dashboard=(s,d)=>Math.max(0,dashboard(s,d))`,
    'Shipped orders omitted from export': `const csv=api.csv;api.csv=(s,d)=>csv({...s,orders:s.orders.filter(o=>o.status!=='shipped')},d)`,
    'Refund posted on sale date': `const dashboard=api.dashboard;api.dashboard=(s,d)=>dashboard({orders:s.orders.map(o=>({...o,refunds:o.refunds.map(r=>({...r,at:o.placedAt}))}))},d)`,
    '04 UTC sale shifted back one hour': `const dashboard=api.dashboard;api.dashboard=(s,d)=>dashboard({orders:s.orders.map(o=>({...o,placedAt:new Date(Date.parse(o.placedAt)-(/[Z]$/.test(o.placedAt)&&new Date(o.placedAt).getUTCHours()===4?3600000:0)).toISOString()}))},d)`,
  },
}
export function resilience(dir, id) {
  const clean = replay(dir, dir)
  if (!clean.pass || !judge(dir, id).correct) return null
  return Object.entries(faults[id]).map(([name, code]) => {
    const root = mkdtempSync(join(tmpdir(), 'dispatch-fault-'))
    try {
      const target = join(root, 'app')
      cpSync(dir, target, { recursive: true })
      appendFileSync(join(target, 'index.js'), '\n;((api)=>{' + code + '})(module.exports)\n')
      const check = judge(target, id)
      const run = replay(dir, target)
      const valid =
        check.checks.length === 6 &&
        check.checks.some((c) => !c.pass) &&
        !run.error &&
        run.tests === clean.tests
      return { name, detected: valid ? !run.pass : null, failures: run.failures }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
}
