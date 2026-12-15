import {metrics} from './controller.mjs'
const h=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function preview(e,image){
 if(image&&/^[A-Za-z0-9+/=]+$/.test(image))return `<div class="well"><small>${e.expected?'After':'Before'} · ${h(e.source.slice(0,8))}</small><img style="display:block;width:100%;margin-top:12px" alt="Active list" src="data:image/png;base64,${image}"></div>`

 const v=e.view
 if(!v?.items)return ''
 return `<div class="well"><small>${e.expected?'After':'Before'} · ${h(e.source.slice(0,8))}</small>
 <article><strong>${h(v.title)}</strong><span class="pill">${h(v.filter)}</span>
 ${v.items.map(t=>`<div class="row ${t.done?'done':''}">${t.done?'✓':'○'}　${h(t.title)}</div>`).join('')}</article></div>`
}
export function render(s,images=[]){
 const last=k=>s.events.findLast(e=>e.stage===k)??{}
 const m=metrics(s),build=last('build'),gate=last('verify'),votes=last('review').votes??[],ev=last('eval'),decision=last('human')
 const dissent=votes.filter(v=>!v.accept), evidence=gate.evidence??[]
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
 <title>${h(s.task.title)} · Handoff</title><style>
 *{box-sizing:border-box}body{margin:0 auto;max-width:948px;padding:0 5% 60px;color:#202627;font:16px/1.5 -apple-system,BlinkMacSystemFont,system-ui,sans-serif}
 header,footer,summary,.flex{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
 header{padding:24px 0;border-bottom:1px solid #e2e6e7;font-size:14px}b{font-weight:620}
 h1{font-size:clamp(31px,5vw,47px);letter-spacing:-.047em;line-height:1.09;margin:34px 0 14px}p{margin:6px 0 14px;color:#535c62}
 h2{font-size:20px;letter-spacing:-.025em;margin:26px 0 10px}
 small,footer{font-size:13px;color:#59646c} .pill{background:#e3f2ee;border-radius:20px;padding:4px 11px;color:#145d52;font-size:13px}
 .callout{padding:18px 21px;background:#fff6e6;border-left:3px solid #b67818;margin:20px 0;border-radius:4px 13px 13px 4px}
 .callout p{margin:4px 0;color:#684815}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(285px,100%),1fr));gap:14px}
 .well{background:#f1f4f6;padding:14px 18px 18px;border-radius:18px}article{margin-top:10px;background:white;padding:18px;border-radius:12px;box-shadow:0 3px 10px #1725370a}strong{letter-spacing:-.04em;font-size:22px}article span{float:right}
 .row{border-top:1px solid #edf0f2;padding:9px 0;margin-top:6px}.done{text-decoration:line-through;color:#747d82}
 nav{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:19px 0;color:#67757b;font-size:13px}
 nav a{background:#eaf4f1;color:#155349;border-radius:7px;padding:6px 9px;text-decoration:none}nav a.fail{background:#fff1dd;color:#804300}
 details{border-top:1px solid #e0e5e6;padding:14px 0;overflow-wrap:anywhere}summary{cursor:pointer;font-weight:580;justify-content:flex-start}summary:before{content:'＋';color:#56616b}details[open]>summary:before{content:'−'}summary small{margin-left:auto;font-weight:400}
 pre{white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.7 ui-monospace,monospace;background:#f6f8fa;padding:15px;border-radius:10px}.add{color:#0b6348;background:#d6f3e6}.del{color:#933732;background:#ffe7e3}footer{margin-top:22px}
 </style><header><b>Turnstone　/　Review</b><span>${s.task.demo?'Scripted demo · ':''}${h(gate.level??s.level)}　<span class="pill">${s.stage==='human'?'Awaiting human review':h(s.stage)}</span></span></header>
 <h1>${h(s.task.title)}</h1><p>${h(s.task.intent)}</p>
 <small>${h(s.candidate?.slice(0,12))}　·　${m.ms} ms elapsed　·　${m.builds} builds　·　${m.checks} checks　·　${m.retries} retries</small>
 ${build.focus?`<div class="callout"><b>${h(build.focus)}</b>${dissent.map(v=>`<p>${votes.length-dissent.length} of ${votes.length} support the change. ${h(v.name)} disagreed: ${h(v.why)}</p>`).join('')}</div>`:''}
 ${build.cause?`<h2>What changed</h2><p>${h(build.cause)} ${h(build.note)}</p>`:''}
 <div class="grid">${evidence.filter(x=>x.key==='regression'||gate.level==='light').map((x,i)=>preview(x,images[i])).join('')}</div>
 ${images.length?'<small>Chromium screenshots · supplemental, outside signed record</small>':evidence.some(x=>x.view)?'<small>Rendered check data · not browser screenshots</small>':''}
 <h2>Execution</h2><nav>${s.events.map((e,i)=>`<a class="${e.pass===false||e.accept===false?'fail':''}" href="#step${i}">${h(e.stage)}</a> →`).join(' ')} ${h(s.stage)}</nav>
 <details><summary>Verification <small>${evidence.length?evidence.filter(e=>e.pass).length+' / '+evidence.length+' met expectations':'No checks recorded'}</small></summary>
 ${evidence.map(x=>`<div class="row"><b>${h(x.key)} · ${x.observed?'pass':'fail'}${!x.expected?' (failure expected on base)':''}</b><br>${h(x.detail)}<br><small>Source ${h(x.source.slice(0,12))} · Evidence ${h(x.ref.slice(0,12))}</small></div>`).join('')}</details>
 <details><summary>Code changes</summary><pre>${(s.diff??'').split('\n').map(l=>`<span class="${l.startsWith('+')?'add':l.startsWith('-')?'del':''}">${h(l)}</span>`).join('\n')}</pre></details>
 <details><summary>Agent recommendations <small>${votes.length} votes</small></summary>${votes.map(v=>`<p><b>${h(v.name)} · ${v.accept?'support':'object'}</b>　${h(v.why)}</p>`).join('')}</details>
 <details open><summary>Evaluation <small>${h(ev.fit)}</small></summary><p>${h(ev.note)} ${h(ev.next)}</p><small>Tokens: ${m.tokens??'unknown'}</small></details>
 <details open><summary>Human decision</summary><p>${decision.action?h(decision.action)+' · '+h(decision.reason):'No signed decision recorded.'}</p></details>
 <h2>Run history</h2>${s.events.map((e,i)=>`<details id="step${i}"><summary>${h(e.stage)} <small>${e.ms} ms</small></summary><pre>${h(JSON.stringify(e,null,2))}</pre></details>`).join('')}
 <footer>Handoff by Turnstone <span>Snapshot at generation · no release action</span></footer></html>`
}
