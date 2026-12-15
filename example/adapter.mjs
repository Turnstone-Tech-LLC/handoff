// Trusted demo code only. node:vm is NOT a security boundary.
import vm from 'node:vm'
const expected=['Book the studio','Send proofs','Collect prints'].map((title,i)=>({title,done:i===1}))
const unfinished=expected.filter(item=>!item.done)
const matches=(rows,want)=>rows.length===want.length &&
  want.every(({title,done},i)=>rows[i]?.title===title && rows[i].done===done)

export function minimum(paths){
  if(paths.every(x=>x==='README.md'))return 'none'
  return paths.some(x=>x!=='list.js')?'light':'test-only'
}
export function build(files){
  const api=vm.runInNewContext(files['list.js']+'\n;({visible,remaining,label})',{}, {timeout:500})
  const items=structuredClone(expected)
  const completed=expected.map(item=>({...item,done:true}))
  return {label:api.label,count:api.remaining(items),all:api.visible(items,false),active:api.visible(items,true),
    completedCount:api.remaining(completed)}
}
export function test(x){return {ok:x.count===2,detail:'Remaining: '+x.count+' / expected 2'}}
export function smoke(x,{expectedLabel}={}){
  const labelOK=expectedLabel===undefined?!!x.label:x.label===expectedLabel
  const detail=x.label+(expectedLabel?' (expected '+expectedLabel+')':'')+' · All shows '+x.all.map(y=>y.title).join(', ')
  return {ok:labelOK&&matches(x.all,expected),detail,view:{title:x.label,filter:'All',items:x.all}}
}
export function acceptance(x){
  return {ok:x.completedCount===0,detail:'Remaining after completing all tasks: '+x.completedCount+' / expected 0'}
}
export function regression(x){
  const rows=x.active.map(y=>y.title)
  return {ok:matches(x.active,unfinished),reproduced:matches(x.active,expected)&&matches(x.all,expected),
    detail:'Active shows '+rows.join(', '),view:{title:x.label,filter:'Active',items:x.active}}
}
