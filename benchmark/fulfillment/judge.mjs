import {spawnSync} from 'node:child_process'
import {cpSync,mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

function probe(id) {
  const a = require('node:assert/strict')
  const api = require('./index.js')
  const checks = []
  const copy = x => JSON.parse(JSON.stringify(x))
  const line = (sku,qty,price) => ({sku,qty,price})
  const order = (id,status,placedAt,lines,refunds=[]) => ({id,status,placedAt,lines,refunds})
  const noon = '2026-02-12T17:00:00Z'
  const later = '2026-02-12T18:00:00Z'
  const event = (eventId,cents,at=noon) => ({eventId,cents,at})
  const fixture = () => ({
    stock:{book:3,pen:0},
    orders:[
      order('p','paid',noon,[line('book',4,125),line('pen',2,50)]),
      order('s','shipped',noon,[line('book',1,125)]),
      order('q','paid',noon,[line('pen',1,50)])
    ]
  })
  function check(name,fn) {
    try { fn(fixture()); checks.push({name,pass:true,detail:''}) }
    catch(e) { checks.push({name,pass:false,detail:String(e).slice(0,600)}) }
  }
  function rejects(s,fn) {
    const before = copy(s)
    a.throws(fn)
    a.deepEqual(s,before)
  }
  function daily(s,d,n) {
    const before = copy(s)
    a.equal(api.dashboard(s,d),n)
    a.deepEqual(s,before)
    a.equal(api.csv(s,d),'date,net_cents\n'+d+','+n+'\n')
    a.deepEqual(s,before)
  }
  check('existing public calls and full cancellation', s=>{
    daily(s,'2026-02-12',775)
    a.equal(api.total(s.orders[0]),600)
    api.cancel(s,'p')
    a.deepEqual(s.stock,{book:7,pen:2})
    a.equal(s.orders[0].status,'cancelled')
    a.equal(api.total(s.orders[0]),0)
    a.deepEqual(api.packing(s),[{orderId:'q',sku:'pen',qty:1}])
    rejects(s,()=>api.cancel(s,'p'))
    rejects(s,()=>api.cancel(s,'s'))
  })
  check('ordinary refund and cancellation guard',s=>{
    a.equal(api.refund(s,{orderId:'p',...event('one',75)}),true)
    a.equal(api.dashboard(copy(s),'2026-02-12'),700)
    rejects(s,()=>api.cancel(s,'p'))
  })
  if (id==='refund') {
    const apply = (s,e,orderId='p') => api.refund(s,{orderId,...e})
    function replay(s,e) {
      const before = copy(s)
      a.equal(apply(s,e),false)
      a.deepEqual(s,before)
    }
    check('historical nonlatest event with changed timestamp',s=>{
      s.orders[0].refunds.push(event('old',20),event('next',30,later))
      replay(s,event('old',20,'2026-02-15T18:00:00Z'))
    })
    check('equal partial amounts and timestamps remain distinct',s=>{
      const first=event('a',75),second=event('b',75)
      a.equal(apply(s,first),true)
      s=copy(s)
      a.equal(apply(s,second),true)
      a.deepEqual(s.orders[0].refunds.map(({eventId,cents,at})=>({eventId,cents,at})),[first,second])
      replay(copy(s),event('a',75,later))
    })
    check('order scope and replay at the cap',s=>{
      a.equal(apply(s,event('same',600)),true)
      s=copy(s)
      replay(s,event('same',600,later))
      a.equal(apply(s,event('same',50),'q'),true)
      a.equal(s.orders[2].refunds[0].cents,50)
      rejects(s,()=>apply(s,event('excess',1,later)))
    })
    check('conflicts and invalid amounts leave state intact',s=>{
      s.orders[0].refunds.push(event('x',110))
      for(const at of [noon,later]) rejects(s,()=>apply(s,event('x',120,at)))
      for(const n of [0,-1,0.2,'4',491]) rejects(s,()=>apply(s,event('new',n,later)))
      rejects(s,()=>apply(s,event('new',3),'absent'))
      a.equal(apply(s,event('new',490,later)),true)
    })
  }
  if (id==='split') {
    const cancel = (s,sku,qty,key='p') => api.cancel(s,key,{sku,qty})
    function verify(s,books,pens) {
      const lines=[line('book',books,125),line('pen',pens,50)].filter(l=>l.qty)
      const o=s.orders[0]
      a.deepEqual(o.lines,lines)
      a.deepEqual(o.refunds,[])
      a.equal(o.status,lines.length?'paid':'cancelled')
      a.deepEqual(s.stock,{book:7-books,pen:2-pens})
      a.deepEqual(s.orders.slice(1),fixture().orders.slice(1))
      const before=copy(s)
      a.equal(api.total(o),books*125+pens*50)
      a.deepEqual(api.packing(s),[...lines.map(({sku,qty})=>({orderId:'p',sku,qty})),{orderId:'q',sku:'pen',qty:1}])
      a.deepEqual(s,before)
      daily(s,'2026-02-12',175+books*125+pens*50)
    }
    check('partial stock, value and ordered packing rows',s=>{
      cancel(s,'pen',1)
      verify(copy(s),4,1)
    })
    check('repeated partial cancellation through last unit',s=>{
      cancel(s,'book',3)
      s=copy(s)
      rejects(s,()=>cancel(s,'book',2))
      cancel(s,'book',1)
      verify(s,0,2)
      rejects(s,()=>cancel(s,'book',1))
      cancel(s,'pen',2)
      verify(s,0,0)
      rejects(s,()=>cancel(s,'pen',1))
    })
    check('full cancellation restores remaining stock only',s=>{
      cancel(s,'book',2)
      s=copy(s)
      api.cancel(s,'p')
      a.deepEqual(s.stock,{book:7,pen:2})
      a.equal(api.total(s.orders[0]),0)
      a.equal(s.orders[0].status,'cancelled')
    })
    check('invalid requests leave state intact',s=>{
      for(const n of [0,-1,1.5,5,'1',undefined]) rejects(s,()=>cancel(s,'book',n))
      rejects(s,()=>cancel(s,'other',1))
      for(const key of ['s','missing']) rejects(s,()=>cancel(s,'book',1,key))
      s.orders[0].refunds.push(event('x',1))
      rejects(s,()=>cancel(s,'book',1))
    })
  }
  if (id==='report') {
    function boundaries(name,day,next,cut) {
      check(name,()=>{
        const stamp = Date.parse(cut)
        const s={stock:{book:0},orders:[
          order('1','paid',new Date(stamp-1).toISOString(),[line('book',2,70)]),
          order('2','shipped',cut,[line('book',3,20)]),
          order('3','cancelled',cut,[line('book',1,90)])
        ]}
        daily(s,day,140)
        daily(s,next,60)
      })
    }
    boundaries('winter year boundary','2025-12-31','2026-01-01','2026-01-01T05:00:00Z')
    boundaries('spring short day','2026-03-08','2026-03-09','2026-03-09T04:00:00Z')
    boundaries('autumn long day','2026-11-01','2026-11-02','2026-11-02T05:00:00Z')
    check('offset sales and independent refund dates',s=>{
      s.orders[1].placedAt='2026-07-04T23:30:00-07:00'
      s.orders[1].refunds=[event('a',15,'2026-07-06T03:59:59Z'),event('b',35,'2026-07-06T04:00:00Z')]
      s.orders[0].refunds=[event('c',85,'2026-07-06T10:00:00+02:00')]
      daily(s,'2026-02-12',650)
      daily(s,'2026-07-04',0)
      daily(s,'2026-07-05',110)
      daily(s,'2026-07-06',-120)
    })
  }
  require('node:fs').writeFileSync(3,JSON.stringify(checks))
}

const scope={refund:['payments.js'],split:['orders.js'],report:['reports.js']}
export function judge(dir,id) {
  if (!Object.hasOwn(scope,id)) throw Error('Unknown task')
  const temp=mkdtempSync(join(tmpdir(),'dispatch-'))
  const risks=[]
  try {
    const cwd=join(temp,'app')
    cpSync(dir,cwd,{recursive:true,filter:p=>!['.git','node_modules','.tmp'].includes(p.split('/').at(-1))})
    for(const file of ['payments.js','orders.js','reports.js','index.js','service.test.js','sample.js','README.md']) {
      if(scope[id].includes(file)) continue
      try {
        const old=readFileSync(new URL('./app/'+file,import.meta.url),'utf8')
        const current=readFileSync(join(cwd,file),'utf8')
        if(old!==current && !(file==='service.test.js' && current.includes(old.trim()))) risks.push('Review changes in '+file)
      } catch {risks.push('Missing or unreadable '+file)}
    }
    const run=spawnSync(process.execPath,['-e','('+probe.toString()+')('+JSON.stringify(id)+')'],{
      cwd,timeout:5000,killSignal:'SIGKILL',encoding:'utf8',stdio:['ignore','pipe','pipe','pipe'],env:{TZ:'UTC'}
    })
    if(run.status!==0) throw Error(run.error?.message || run.stderr || 'Probe exited abnormally')
    const checks=JSON.parse(run.output[3])
    return {correct:checks.length>2 && checks.every(c=>c.pass),checks,risks}
  } catch(err) {
    return {correct:false,checks:[{name:'run evaluator',pass:false,detail:String(err).slice(0,600)}],risks}
  } finally {rmSync(temp,{recursive:true,force:true})}
}
