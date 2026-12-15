import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdtempSync,cpSync,writeFileSync,readFileSync,appendFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {start,record,check,challenge,decide,metrics} from '../src/controller.mjs'
import {render} from '../src/report.mjs'
import * as adapter from '../example/adapter.mjs'
const plan={level:'full',criteria:'active only',note:'fix'}
const build={note:'filter',cause:'ignored',focus:'keyboard'}
function fixture(t,minimum='full'){
 const root=mkdtempSync(tmpdir()+'/runner-'),a=root+'/base',b=root+'/work'
 t.after(()=>rmSync(root,{recursive:true}))
 for(const p of [a,b])cpSync('example/todo',p,{recursive:true})
 const file=b+'/list.js'
 writeFileSync(file,readFileSync(file,'utf8').replace('return items\n','return active ? items.filter(t=>!t.done) : items\n'))
 const s=start({title:'<script>',intent:'active',minimum},a)
 return {s,a,b,file}
}
function ready(t){
 const f=fixture(t),{s,a,b}=f
 record(s,'plan',plan);record(s,'skeptic',{accept:true,note:'bounded'})
 record(s,'build',build);check(s,a,b,adapter)
 return f
}
function pending(t){
 const f=ready(t),s=f.s
 record(s,'review',{candidate:s.candidate,note:'split',votes:[true,true,false].map((accept,i)=>({name:'v'+i,why:'reason',accept}))})
 record(s,'eval',{note:'test',fit:'too-light',gap:'focus',next:'keyboard'})
 return f
}
test('two builds for four checks; red base and green work',t=>{
 const {s}=ready(t)
 assert.equal(metrics(s).checks,4);assert.equal(metrics(s).builds,2)
 assert.deepEqual(s.events.at(-1).evidence.map(e=>e.observed),[true,true,false,true])
 assert.equal(metrics(s).tokens,null);assert.equal(s.stage,'review')
})
test('cannot skip controller checks or claim a human action',t=>{
 const {s}=fixture(t)
 assert.throws(()=>record(s,'plan',{...plan,by:'human'}))
 assert.throws(()=>record(s,'verify',{note:'passed'}))
})
test('third planning rejection blocks',t=>{
 const {s}=fixture(t)
 for(let i=0;i<3;i++){record(s,'plan',plan);record(s,'skeptic',{accept:false,note:'scope'})}
 assert.equal(s.stage,'blocked')
})
test('failed checks never reach review',t=>{
 const {s,a,b,file}=fixture(t)
 record(s,'plan',plan);record(s,'skeptic',{accept:true,note:'ok'})
 for(let i=0;i<3;i++){
  appendFileSync(file,'\n');record(s,'build',build)
  check(s,a,b,{...adapter,test:()=>({ok:false,detail:'red'})})
 }
 assert.equal(s.stage,'blocked')
})
test('non-doc changes cannot silently skip tests',t=>{
 const {s,a,b}=fixture(t,'none')
 record(s,'plan',{...plan,level:'none'});record(s,'build',build);check(s,a,b,adapter)
 assert.equal(metrics(s).checks,1)
})
test('reject unrelated reviews and tied votes require rework',t=>{
 const {s}=ready(t)
 const votes=[true,false].map((accept,i)=>({name:'r'+i,why:'scope',accept}))
 assert.throws(()=>record(s,'review',{candidate:'another',note:'ok',votes}))
 record(s,'review',{candidate:s.candidate,note:'split',votes})
 assert.equal(s.stage,'build')
})
test('signed minority override, not a self-approval',t=>{
 const {s,a,b}=pending(t),{publicKey,privateKey}=generateKeyPairSync('ed25519')
 assert.throws(()=>challenge(s,'approve','ok'))
 const sig=sign(null,challenge(s,'override','tracked'),privateKey)
 assert.throws(()=>decide(s,a,b,publicKey,'override','changed',sig))
 decide(s,a,b,publicKey,'override','tracked',sig)
 assert.equal(s.stage,'approved')
})
test('stale work invalidates even a real signature',t=>{
 const {s,a,b,file}=pending(t),{publicKey,privateKey}=generateKeyPairSync('ed25519')
 const sig=sign(null,challenge(s,'reject','reason'),privateKey)
 appendFileSync(file,'\n')
 assert.throws(()=>decide(s,a,b,publicKey,'reject','reason',sig),/candidate changed/)
})
test('offline review escapes markup and retains dissent',t=>{
 const html=render(pending(t).s)
 assert(!html.includes('<script>'));assert.match(html,/2 of 3/);assert.match(html,/v2 disagreed/)
})
