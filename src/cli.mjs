import {writeFileSync,readFileSync,renameSync,unlinkSync,openSync,closeSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {start,record,check,metrics,challenge,decide} from './controller.mjs'
import {render} from './report.mjs'
const [command,folder,arg,reason,sig]=process.argv.slice(2)
if(!folder)throw Error('node src/cli.mjs init|next|record|verify|challenge|decide RUN ... (see README)')
const path=name=>join(folder,name), base=path('base'),work=path('work')
const json=f=>JSON.parse(readFileSync(f,'utf8'))
const lock=path('.lock')
closeSync(openSync(lock,'wx'))
try{
 const file=path('run.json')
 const s=command==='init'?start(json(arg),base):json(file)
 switch(command){
 case 'init':openOnce(file);break
 case 'next':console.log(JSON.stringify({stage:s.stage,candidate:s.candidate,task:s.task,latest:s.events.at(-1)},null,2));break
 case 'record':record(s,arg,json(0));break
 case 'verify':check(s,base,work,await import(pathToFileURL(resolve(arg)).href));break
 case 'challenge':process.stdout.write(challenge(s,arg,reason));break
 case 'decide':decide(s,base,work,readFileSync(process.env.REVIEW_PUBLIC_KEY),arg,reason,readFileSync(sig));break
 default:throw Error('unknown command')
 }
 if(!['next','challenge'].includes(command)){
   const publish=(name,value)=>{writeFileSync(path(name+'.tmp'),value);renameSync(path(name+'.tmp'),path(name))}
   publish('run.json',JSON.stringify(s,null,2))
   publish('review.html',render(s))
   publish('eval.json',JSON.stringify({run:s.id,candidate:s.candidate,stage:s.stage,...metrics(s),assessment:s.events.find(e=>e.fit),verification:s.events.filter(e=>e.evidence)},null,2))
   console.log(s.stage)
 }
}finally{unlinkSync(lock)}
function openOnce(file){closeSync(openSync(file,'wx'))}
