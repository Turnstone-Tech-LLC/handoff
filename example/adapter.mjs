// Trusted demo code only. node:vm is NOT a security boundary.
import vm from 'node:vm'
export function minimum(paths){
  if(paths.every(x=>x==='README.md'))return 'none'
  return paths.some(x=>x!=='list.js')?'light':'test-only'
}
export function build(files){
  const api=vm.runInNewContext(files['list.js']+'\n;({visible,remaining,label})',{}, {timeout:500})
  const items=['Book the studio','Send proofs','Collect prints'].map((title,i)=>({title,done:i===1}))
  return {label:api.label,count:api.remaining(items),all:api.visible(items,false),active:api.visible(items,true)}
}
export function test(x){return {ok:x.count===2,detail:'Remaining: '+x.count+' / expected 2'}}
export function smoke(x){
  return {ok:!!x.label&&x.all.length===3,detail:x.label+' · All shows '+x.all.length+' items',view:{title:x.label,filter:'All',items:x.all}}
}
export function regression(x){
  const rows=x.active.map(y=>y.title)
  return {ok:JSON.stringify(rows)===JSON.stringify(['Book the studio','Collect prints']),detail:'Active shows '+rows.join(', '),view:{title:x.label,filter:'Active',items:x.active}}
}
