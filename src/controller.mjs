import {createHash,verify,randomUUID} from 'node:crypto'
import {readFileSync as read,readdirSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'

export const tiers=['none','test-only','light','full']
const hash=x=>createHash('sha256').update(x).digest('hex')
function required(...values){
  for(const v of values) assert(typeof v==='string' && v.trim(),'missing text')
}
export function snapshot(dir){
  const files={}
  function walk(path){
    for(const name of readdirSync(join(dir,path)).sort()){
      const key=join(path,name), file=join(dir,key), stat=lstatSync(file)
      assert(!stat.isSymbolicLink(),'no symlinks')
      if(stat.isDirectory()) walk(key)
      else {
        assert(stat.isFile() && stat.size<500000,'small text files only')
        const data=read(file)
        assert(!data.includes(0) && Buffer.from(data.toString()).equals(data),'UTF-8 only')
        Object.defineProperty(files,key,{value:data.toString(),enumerable:true})
      }
    }
  }
  walk('')
  return {id:hash(JSON.stringify(files)),files}
}
export function start(task,base){
  required(task.title,task.intent)
  assert(tiers.includes(task.minimum))
  return {id:randomUUID(),task,base:snapshot(base).id,stage:'plan',events:[],plans:0,attempts:0,started:Date.now()}
}
function move(s,to,data){
  const now=Date.now()
  s.events.push({stage:s.stage,at:now,ms:now-(s.events.at(-1)?.at??s.started),...data})
  s.stage=to
}
function retry(s){return s.attempts>=3?'blocked':'build'}
export function record(s,role,d){
  assert.equal(s.stage,role)
  assert(!('human' in d || 'override' in d || 'by' in d),'reserved decision')
  const tokens=d.tokens??null
  assert(tokens===null || Number.isSafeInteger(tokens)&&tokens>=0)
  required(d.note)
  const event={note:d.note,tokens}
  switch(role){
    case 'plan':
      required(d.criteria,d.level)
      assert(tiers.includes(d.level))
      s.level=tiers[Math.max(tiers.indexOf(d.level),tiers.indexOf(s.task.minimum))]
      s.plans++
      move(s,s.level==='none'&&s.plans===1?'build':'skeptic',{...event,criteria:d.criteria,recommended:d.level,effective:s.level})
      break
    case 'skeptic':
      assert.equal(typeof d.accept,'boolean')
      move(s,d.accept?'build':s.plans>=3?'blocked':'plan',{...event,accept:d.accept})
      break
    case 'build':
      required(d.cause,d.focus)
      s.attempts++
      move(s,'verify',{...event,cause:d.cause,focus:d.focus})
      break
    case 'review':
      assert.equal(d.candidate,s.candidate)
      assert(Array.isArray(d.votes)&&d.votes.length)
      const votes=d.votes.map(({name,accept,why})=>{
        required(name,why); assert.equal(typeof accept,'boolean')
        return {name,accept,why}
      })
      assert.equal(new Set(votes.map(v=>v.name)).size,votes.length)
      move(s,votes.filter(v=>v.accept).length>votes.length/2?'eval':retry(s),{...event,votes,candidate:s.candidate})
      break
    case 'eval':
      assert(['appropriate','too-light','too-heavy','unknown'].includes(d.fit))
      required(d.gap,d.next)
      move(s,'human',{...event,fit:d.fit,gap:d.gap,next:d.next})
      break
    default: throw Error('not an agent stage')
  }
}
function pinned(s,base,work){
  assert.equal(snapshot(base).id,s.base,'base changed')
  assert.equal(snapshot(work).id,s.candidate,'candidate changed')
}
export function check(s,base,work,adapter){
  assert.equal(s.stage,'verify')
  const a=snapshot(base), b=snapshot(work)
  assert.equal(a.id,s.base,'base changed')
  assert.notEqual(b.id,a.id,'empty change')
  const diff=spawnSync('git',['diff','--no-index','--no-ext-diff','--no-textconv','--','base','work'],{cwd:join(work,'..'),encoding:'utf8'})
  assert(diff.status===1 && diff.stdout,'expected sibling base and work')
  s.candidate=b.id
  s.diff=diff.stdout
  const changed=[...new Set([...Object.keys(a.files),...Object.keys(b.files)])].filter(k=>a.files[k]!==b.files[k])
  const floor=adapter.minimum(changed)
  assert(tiers.includes(floor))
  const level=tiers[Math.max(tiers.indexOf(floor),tiers.indexOf(s.level),changed.every(k=>/\.md$/i.test(k))?0:1)]
  const evidence=[],cache=new Map()
  function build(x){
    if(!cache.has(x.id)) cache.set(x.id,adapter.build(Object.freeze(x.files)))
    return cache.get(x.id)
  }
  function probe(x,key,want=true){
    const result=adapter[key](build(x))
    assert.equal(typeof result.ok,'boolean')
    required(result.detail)
    const artifact={source:x.id,key,observed:result.ok,expected:want,detail:result.detail,view:result.view??null}
    evidence.push({...artifact,ref:hash(JSON.stringify(artifact)),pass:result.ok===want})
  }
  if(level!=='none') probe(b,'test')
  if(['light','full'].includes(level)) probe(b,'smoke')
  if(level==='full'){probe(a,'regression',false);probe(b,'regression')}
  pinned(s,base,work)
  const pass=evidence.every(x=>x.pass)
  move(s,pass?'review':retry(s),{level,pass,builds:cache.size,candidate:b.id,evidence})
}
export function metrics(s){
  const checks=s.events.filter(e=>e.evidence),agents=s.events.filter(e=>'tokens' in e)
  return {builds:checks.reduce((n,e)=>n+e.builds,0),checks:checks.flatMap(e=>e.evidence).length,
    retries:Math.max(0,s.plans-1)+Math.max(0,s.attempts-1),ms:(s.events.at(-1)?.at??s.started)-s.started,
    tokens:agents.every(e=>e.tokens!==null)?agents.reduce((n,e)=>n+e.tokens,0):null}
}
export function challenge(s,action,reason){
  assert.equal(s.stage,'human')
  assert(['approve','reject','override'].includes(action))
  required(reason)
  const dissent=s.events.findLast(e=>e.votes).votes.some(v=>!v.accept)
  assert(action==='reject'||action===(dissent?'override':'approve'),'acknowledge minority view')
  return Buffer.from(JSON.stringify({run:s.id,candidate:s.candidate,record:hash(JSON.stringify(s)),action,reason}))
}
export function decide(s,base,work,publicKey,action,reason,signature){
  pinned(s,base,work)
  const msg=challenge(s,action,reason)
  assert(verify(null,msg,publicKey,signature),'bad signature')
  move(s,action==='reject'?'rejected':'approved',{action,reason,signature:signature.toString('base64'),payload:msg.toString()})
}
