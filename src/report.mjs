import { metrics } from './controller.mjs'
import { efficiency } from './efficiency.mjs'

const h = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const short = (id) => h(id?.slice(0, 12))
const paragraph = (label, text) => (text ? `<p><b>${h(label)}</b> ${h(text)}</p>` : '')
const stageNames = {
  intake: 'Awaiting a routing decision',
  plan: 'Planning',
  skeptic: 'Checking the plan',
  build: 'Change requested',
  verify: 'Awaiting verification',
  review: 'Awaiting recommendations',
  eval: 'Awaiting evaluation',
  human: 'Awaiting human review',
  blocked: 'Blocked',
  approved: 'Approved',
  rejected: 'Rejected',
}

function blockedSummary(latest, gate, failure, noBuild) {
  let title = 'Run stopped before approval'
  let next = 'Resolve the blocker and start a new run.'
  if (noBuild && ['plan', 'skeptic'].includes(latest?.stage)) {
    title = 'Stopped before implementation'
    next = 'Correct the plan or its required fields and start a new run.'
  } else if (gate.error === 'empty change' || gate.reason?.startsWith('No change submitted')) {
    title = 'No change submitted'
    next = 'Submit the requested edit in a new run or explain what prevents it.'
  } else if (latest?.stage === 'review' && latest.votes?.length && !latest.error && failure) {
    title = 'Review blocked the proposal'
    next = 'Address the objections below and submit a revised proposal in a new run.'
  } else if (gate.error || gate.raised) {
    title = 'Verification incomplete'
    next = 'Resolve the interruption and repeat verification in a new run.'
  } else if (gate.pass === false) {
    title = 'Verification failed'
    next = 'Revise the proposal and repeat verification in a new run.'
  }
  const evidence = gate.evidence ?? []
  const result = gate.pass && evidence.length
    ? 'Checks met expectations. '
    : gate.error && evidence.length
      ? 'Only partial results are available. '
      : noBuild && !evidence.length
        ? 'No candidate or workflow checks recorded. '
        : ''
  return `<aside class="blocked" aria-label="Run blocked">
    <h2>${title}</h2>
    <p>${result}This run is closed and cannot be approved.</p>
    ${paragraph('Reason', failure)}
    ${paragraph('Next', next)}
  </aside>`
}

function verdict(gate, decision) {
  if (decision.signature) return paragraph(`Signed ${decision.action}.`, decision.reason)
  if (!gate.pass) return ''
  const checks = gate.evidence ?? []
  if (gate.keep) return '<p>No files changed, so no checks ran.</p>'
  if (!checks.length) return '<p>No checks required at this level.</p>'
  const reproduced = checks.some((e) => e.key === 'regression' && !e.expected && e.pass)
  return `<p class="passed">✓ ${checks.length} ${checks.length === 1 ? 'check met' : 'checks met'} expectations${reproduced ? ' · Bug reproduced on the original' : ''}</p>`
}

const seconds = (ms) => (Number.isFinite(ms) ? (ms / 1000).toFixed(ms < 1000 ? 3 : 1) + ' s' : 'unknown')
const coverage = (fit) =>
  ({
    'too-light': 'Coverage gap',
    'too-heavy': 'Excess verification',
    appropriate: 'Coverage appropriate',
    unknown: 'Coverage unknown',
  })[fit] ?? 'Unassessed'

function attention({ focus, ev, votes, dissent, failure, stage, focusResults, pinned, answer, keep }) {
  const pending = stage === 'human'
  if (!pending && !failure && !focus && !votes.length) return ''
  const lost = focusResults.length === 2 && focusResults.every((tag) => tag === 'BODY')
  const question = lost
    ? 'Should the focus issue block this change?'
    : ev.fit === 'too-light'
      ? 'Request another check or accept the gap?'
      : dissent.length
        ? 'How should the objection be resolved?'
        : keep
          ? 'Should the code stay as it is?'
          : answer
            ? 'Does the answer address the request?'
            : 'Is the evidence sufficient to proceed?'
  const observation =
    focusResults.length !== 2
      ? ''
      : lost
        ? 'Pressing Space left keyboard focus on the page body in both versions.'
        : 'After Space, focus moved to ' +
          focusResults[0] +
          ' on the original and ' +
          focusResults[1] +
          ' on the candidate.'
  const tally =
    votes.length === 1
      ? dissent.length
        ? 'Reviewer objects.'
        : 'Reviewer supports the proposal.'
      : votes.length - dissent.length + ' of ' + votes.length + ' reviewers support the proposal.'
  return `<aside aria-label="Review focus">
    ${failure ? `<p class="failure">${h(failure)}</p>` : ''}
    ${pending ? `<b class="eyebrow">Decision needed</b><h2>${question}</h2>` : ''}
    ${paragraph('Chromium observation', observation)}
    ${ev.fit ? `<p><b class="${ev.fit === 'too-light' ? 'caution' : ''}">${coverage(ev.fit)}</b> ${h(ev.gap)}</p>` : ''}
    ${votes.length ? `<p>${tally} ${dissent.map((v) => `<b class="caution">${h(v.name)} disagreed.</b> ${h(v.why)}`).join(' ')}</p>` : ''}
    ${pending && answer && !votes.length && !ev.gap ? '<p>No independent reviewer assessed this answer.</p>' : ''}
    ${pending && pinned ? `<p>Reject or sign an ${dissent.length ? 'override' : 'approval'} with a reason.</p>` : ''}
    ${ev.next && ev.next.length <= 100 ? paragraph('Next', ev.next) : ''}
    ${focus || ev.next?.length > 100 ? `<details><summary>Review notes</summary>${paragraph('Focus', focus)}${ev.next?.length > 100 ? paragraph('Next', ev.next) : ''}</details>` : ''}
  </aside>`
}

function preview(e, image, base) {
  const v = e.view
  const screenshot = image && /^[A-Za-z0-9+/=]+$/.test(image)
  if (!screenshot && !Array.isArray(v?.items)) return ''
  const label = base ? 'Before' : 'After'
  const content = screenshot
    ? `<img alt="${label} · ${h(v?.filter)}. ${h(e.detail)}" src="data:image/png;base64,${image}">`
    : `<article><div class="spread"><b>${h(v.title)}</b><span>${h(v.filter)}</span></div>
      ${v.items.map((t) => `<div class="row">${t.done ? '✓ <s>' + h(t.title) + '</s>' : '○ ' + h(t.title)}</div>`).join('')}</article>`
  return `<figure><figcaption><b>${label}</b> ${screenshot ? 'Screenshot' : 'Check data'} · <code>${short(e.source)}</code></figcaption>
    ${content}
    <small>${screenshot ? 'Chromium screenshot · supplemental, outside signed record' : 'Reconstructed from check data · not a screenshot'}</small>
  </figure>`
}

function checkResult(e) {
  const result = (value) => (value ? 'pass' : 'fail')
  const reproduction = e.expected ? '' : e.pass ? 'Bug reproduced' : 'Bug not reproduced'
  return `<li>
    <b class="${e.pass ? '' : 'failure'}">${h(e.key)} · ${e.expected ? 'candidate' : 'base'}${reproduction ? ' · ' + reproduction : ''}${e.pass ? '' : ' · mismatch'}</b>
    <p>${h(e.detail)}</p>
    <small>Expected ${result(e.expected)}, observed ${result(e.observed)} · Source ${short(e.source)} · Evidence ${short(e.ref)}</small>
  </li>`
}

function verification(gate, images, base, blocked) {
  const checks = gate.evidence ?? []
  if (!checks.length) {
    if (gate.pass) return ''
    const state = gate.error
      ? 'Verification interrupted.'
      : gate.raised
        ? `Risk increased to ${h(gate.level)}. ${blocked ? 'Checks did not run.' : 'Checks pending.'}`
        : gate.pass === false
          ? 'No checks ran.'
          : 'No checks recorded.'
    return `<p>${state}</p>`
  }
  const views = checks.filter(
    (x) => x.key === 'regression' || (gate.level === 'light' && Array.isArray(x.view?.items)),
  )
  const before = views.find((x) => x.source === base)?.view?.items
  const after = views.find((x) => x.source !== base)?.view?.items
  const removed =
    Array.isArray(before) && Array.isArray(after)
      ? before.filter((row) => !after.some((item) => item.title === row.title)).map((row) => row.title)
      : []
  return `${removed.length ? paragraph('No longer shown', removed.join(', ')) : ''}<div class="views">${views
    .map((x) => {
      const before = x.source === base
      return preview(x, images[before ? 0 : 1], before)
    })
    .join('')}</div>
  <details${gate.pass === false || gate.error ? ' open' : ''}><summary>Verification${gate.error ? ' interrupted · partial results' : ''} <small>${checks.filter((x) => x.pass).length} of ${checks.length} met expectations</small></summary>
    <ul>${checks.map(checkResult).join('')}</ul>
  </details>`
}

function changes(diff) {
  if (!diff) return ''
  const lines = diff
    .split('\n')
    .map((l) => `<span class="${l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : ''}">${h(l)}</span>`)
  return `<details><summary>Code changes</summary><pre class="diff" tabindex="0" aria-label="Source diff">${lines.join('\n')}</pre></details>`
}

const count = (n, noun) => h(n ?? 'unknown') + ' ' + noun + (n === 1 ? '' : 's')
const roleLabels = {
  plan: 'Planner',
  skeptic: 'Skeptic',
  build: 'Implementer',
  review: 'Reviewer',
  eval: 'Evaluator',
}

function estimate(route) {
  const reviewers = route.roles.filter((role) => role === 'review').length
  const roles = [...new Set(route.roles)]
    .map((role) =>
      role === 'review' && reviewers > 1 ? reviewers + ' independent reviewers' : roleLabels[role],
    )
    .join(' → ')
  return `<p><b>${h(route.effort)} effort</b> · ${h(route.level)} verification · ${count(route.calls, 'call')} · ${count(route.builds, 'build')}</p>
    <p>${roles}${route.model ? ' · Requested model ' + h(route.model) : ''}</p>`
}

function routing(s) {
  const { recommendation, selection, routing = [] } = s
  if (!recommendation) return ''
  const choices = routing.map((e) => paragraph(`${e.by} · ${e.action}`, e.reason)).join('')
  const rationale = paragraph('Why', recommendation.reasons.join(' '))
  if (!selection && s.stage === 'blocked') {
    return `<aside aria-label="Routing decision"><h2>Stopped before dispatch</h2>${choices}</aside>
      <details><summary>Recommended first pass</summary>${estimate(recommendation)}${rationale}</details>`
  }
  if (s.stage === 'intake') {
    return `<aside aria-label="Routing decision">
      <b class="eyebrow">${h(s.task.mode)} · Recommended first pass</b>
      <h2>How should we handle this request?</h2>
      ${estimate(recommendation)}${rationale}${choices}
      <p><b>Accept</b> this plan, <b>adjust</b> effort, checks or roles, <b>discuss</b> an open question or <b>stop</b> the run.</p>
      <small>Record a choice and reason with <code>node src/cli.mjs choose RUN</code>. This decision only sets the workflow.</small>
    </aside>`
  }
  const adjusted = routing.some((e) => e.action === 'adjust')
  const route = selection ?? recommendation
  return `<details><summary>Routing · ${h(s.task.mode)}<small>${adjusted ? 'Adjusted' : 'Selected'} · ${h(route.effort)} effort · ${count(route.calls, 'call')} planned</small></summary>
    <b>Recommended first pass</b>${estimate(recommendation)}${rationale}${choices}
    ${adjusted && selection ? '<b>Selected first pass</b>' + estimate(selection) : ''}
    <small>Estimates exclude retries and escalations. The run history records what happened.</small>
  </details>`
}

const tokens = (r) =>
  `${h(r.input ?? 'unknown')} input · ${h(r.output ?? 'unknown')} output · ${h(r.cached ?? 'unknown')} cached`

function roleUsage(r) {
  const name = roleLabels[r.role] + (r.role === 'review' ? ' · ' + r.name : '')
  const contribution = `<p>${h(r.contribution)}</p>`
  if (r.calls == null) return `<li><b>${h(name)}</b> <small>Usage unknown</small>${contribution}</li>`
  return `<li><b>${h(name)}</b>
    <small>${count(r.calls, 'call')} · ${seconds(r.ms)}${r.failed ? ' · ' + h(r.failed) + ' failed' : ''}</small>
    ${contribution}<small>${tokens(r)}</small>
  </li>`
}

function callLog(calls) {
  if (!calls?.length) return ''
  const entry = (c) => `<li>${h(c.name ?? c.role)}${c.attempt ? ' · attempt ' + h(c.attempt) : ''}
    · ${h(c.model ?? 'unknown model')} · ${h(c.effort ?? 'unknown')} effort · ${seconds(c.ms)}${c.ok === false ? ' · failed' : ''}
    <br><small>${tokens(c)}</small></li>`
  return `<details><summary>Call log</summary>
    <p>Each entry shows the model and effort requested, as reported by the transport.</p>
    <ol>${calls.map(entry).join('')}</ol>
  </details>`
}

function cost(s) {
  const total = efficiency(s)
  const { calls, ms, overheadPct, roles, findings } = total
  const summary = calls == null ? 'Call totals unknown' : `${count(calls, 'call')} · ${seconds(ms)} in calls`
  const usage = `<details><summary>Execution cost <small>${summary}</small></summary>
    <p><b>Tokens</b> ${tokens(total)}</p>
    ${overheadPct != null ? `<p>${h(overheadPct)}% of measured call time went to roles outside implementation.</p>` : ''}
    ${calls == null ? '<p>Call records are incomplete or unavailable. Role events alone cannot establish total usage.</p>' : ''}
    <ul>${roles.map(roleUsage).join('')}</ul>
    ${callLog(s.calls)}
  </details>`
  if (!findings.length) return usage
  return `${usage}<details><summary>What to try next <small>${count(findings.length, 'observation')}</small></summary>
    <ul>${findings.map((f) => `<li><p>${h(f.observation)}</p>${paragraph('Experiment', f.experiment)}</li>`).join('')}</ul>
  </details>`
}

function history(s) {
  const m = metrics(s)
  const outcome = (e) => {
    if (e.error) return 'error'
    if (e.raised) return 'higher risk'
    if (e.pass === false || e.accept === false) return 'failed'
    if (e.votes && e.votes.filter((v) => v.accept).length <= e.votes.length / 2) return 'no majority'
    return ''
  }
  const earlier = s.events.filter((e) => e.votes && e.attempt < s.attempts)
  const failed = s.events.filter((e) => e.pass === false).length
  return `<section id="history">
    <h2>Run history</h2>
    <p>${count(s.attempts, 'attempt')} · ${count(failed, 'failed verification')} · ${m.retries} retr${m.retries === 1 ? 'y' : 'ies'}</p>
    ${earlier
      .map((e) =>
        e.votes
          .filter((v) => !v.accept)
          .map((v) => paragraph('Attempt ' + e.attempt + ' · ' + v.name + ' objected', v.why))
          .join(''),
      )
      .join('')}
    <nav aria-label="Execution path">${s.events
      .map((e, i) => {
        const issue = outcome(e)
        return `<a class="${issue ? 'failure' : ''}" href="#step${i}">${h(e.stage)}${e.source ? ' (' + h(e.source) + ')' : ''}${issue ? ' · ' + issue : ''}</a>`
      })
      .join(' ')} <b>${h(stageNames[s.stage] ?? s.stage)}</b></nav>
    ${routing(s)}
    ${cost(s)}
    <details><summary>Run totals and identifiers</summary>
      <p>${seconds(m.ms)} elapsed including waits · ${count(m.builds, 'build')} · ${count(m.checks, 'check')} · Tokens: ${h(m.tokens ?? 'unknown')}</p>
      <small>Run ${h(s.id)}<br>Base ${h(s.base)}<br>Candidate ${h(s.candidate ?? 'unavailable')}
      <br>Task minimum ${h(s.task.minimum)} · Planned ${h(s.level ?? 'unknown')}
      ${s.task.reviewerKey ? '<br>Reviewer fingerprint ' + h(s.task.reviewerKey) : ''}</small>
    </details>
    ${s.events
      .map(
        (e, i) => `<details id="step${i}">
      <summary>${i + 1}. ${h(e.stage)} ${e.attempt ? ' · attempt ' + h(e.attempt) : ''} <small>${h(outcome(e))} ${seconds(e.ms)}</small></summary>
      <pre>${h(JSON.stringify(e, null, 2))}</pre>
    </details>`,
      )
      .join('')}
  </section>`
}

export function render(s, images = [], focusResults = []) {
  // A new proposal invalidates all prior verification, recommendations and evaluation.
  const start = s.events.findLastIndex((e) => e.stage === 'build')
  const attempt = start < 0 ? [] : s.events.slice(start)
  const last = (stage) => attempt.findLast((e) => e.stage === stage) ?? {}
  const build = last('build'),
    gate = last('verify'),
    ev = last('eval'),
    decision = last('human')
  const votes = last('review').votes ?? [],
    dissent = votes.filter((v) => !v.accept)
  const plan = s.events.findLast((e) => e.stage === 'plan') ?? {}
  const { task } = s
  const latest = s.events.at(-1)
  const failure =
    latest?.error ||
    gate.reason ||
    (gate.pass === false
      ? 'Verification failed. Inspect the mismatched checks below.'
      : latest?.accept === false
        ? latest.note
        : votes.length && dissent.length >= votes.length / 2
          ? 'The proposal did not receive a majority.'
          : '')
  const stage = latest?.error ? 'blocked' : s.stage
  const blocked = stage === 'blocked'
  const intent = task.intent !== task.title ? task.intent : ''
  const criteria = [task.intent, task.title].includes(plan.criteria) ? '' : plan.criteria
  const diff = gate.answer || gate.keep ? '' : (gate.diff ?? (gate.candidate ? s.diff : ''))
  const status = `<div class="spread status"><b class="${['blocked', 'rejected'].includes(stage) ? 'failure' : ''}">${h(stageNames[stage] ?? stage)}</b>
      <small>${s.selection || s.level ? 'Verification' : 'Minimum'} · ${h(gate.level ?? s.level ?? s.selection?.level ?? task.minimum)}${gate.candidate ? ' · ' + short(gate.candidate) : ''}</small>
    </div>
    <h1>${h(task.title)}</h1>`
  if (s.recommendation && !s.selection) {
    return page(task, status + paragraph('Intent', intent) + routing(s))
  }
  return page(
    task,
    `${status}
    ${gate.reviewReason ? paragraph('Review route', gate.reviewReason) : ''}
    ${blocked ? blockedSummary(latest, gate, failure, start < 0) : verdict(gate, decision)}
    ${s.selection ? `<small>First pass · ${h(s.selection.effort)} effort · ${count(s.selection.calls, 'call')} planned${s.calls?.length ? ' · ' + count(s.calls.length, 'call') + ' recorded' : ''}</small>` : ''}
    ${attention({ focus: build.focus, ev, votes, dissent, failure: blocked ? '' : failure, stage, focusResults, pinned: task.reviewerKey, answer: gate.answer, keep: gate.keep })}
    ${build.note ? `<h2>${gate.keep ? 'Recommendation · leave the code as it is' : gate.answer ? 'Proposed answer' : gate.pass ? 'What changed' : 'Implementation notes'}</h2>` : ''}
    ${paragraph('Intent', intent)}
    ${criteria ? `<details><summary>Acceptance criteria</summary><p>${h(criteria)}</p></details>` : ''}
    ${paragraph('Cause', build.cause)}
    ${build.note && (gate.answer || build.note !== task.title) ? `<p class="note">${gate.answer || gate.keep || !gate.pass ? '' : '<b>Change</b> '}${h(build.note)}</p>` : ''}
    ${focusResults.length === 2 ? '<p><b>Browser check</b> Completing and reopening a task updated the candidate list.</p>' : ''}
    ${verification(gate, images, s.base, blocked)}
    ${changes(diff)}
    ${
      votes.length
        ? `<details><summary>Agent recommendations</summary>
      ${votes.map((v) => paragraph(`${v.name} · ${v.accept ? 'support' : 'object'}`, v.why)).join('')}
    </details>`
        : ''
    }
    ${ev.fit ? `<details><summary>Evaluation <small>${coverage(ev.fit)}</small></summary><p>${h(ev.note)}</p></details>` : ''}
    <details><summary>Human decision <small>${decision.signature ? 'Signed ' + h(decision.action) : 'Unsigned'}</small></summary>
      ${decision.signature ? paragraph('Reason', decision.reason) : '<p>No signed decision recorded.</p>'}
      <p>${task.reviewerKey ? 'Reviewer key pinned.' : 'Handoff only. No reviewer key was pinned.'} ${stage === 'human' && !task.reviewerKey ? 'Accept, request changes or decline outside this report.' : ''} This snapshot cannot sign or release changes.</p>
    </details>
    ${history(s)}`,
  )
}

function page(task, body) {
  return `<!doctype html>
  <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
  <title>${h(task.title)} · Handoff</title><style>${css}</style></head>
  <body><header class="spread"><b>Handoff</b><small>${task.demo ? 'Scripted demo · ' : ''}Read-only snapshot</small></header>
  <main>${body}
  </main>
  <footer class="spread">Handoff by Turnstone <a href="#">Back to top</a></footer></body></html>`.replace(
    /^ +$/gm,
    '',
  )
}

const css = `
*{box-sizing:border-box}
:root{--ink:#192336;--muted:#515d70;--blue:#254f93;--line:#dbe1e9;--tint:#eff4fb;--warn:#962e18}
body{color:var(--ink);background:#fff;margin:auto;width:min(90%,860px);padding-bottom:36px;
  font:16px/1.52 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;overflow-wrap:anywhere}
.spread,summary,nav{display:flex;align-items:center;gap:5px 12px;flex-wrap:wrap}
.spread{justify-content:space-between}
header{padding:20px 0;border-bottom:1px solid var(--line);letter-spacing:-.03em;font-size:20px}
small,footer{font-size:14px;letter-spacing:normal;color:var(--muted);font-weight:400}
.status{margin-top:30px;color:var(--blue)}
h1,h2{line-height:1.14;letter-spacing:-.035em;text-wrap:balance}
h1{font-size:clamp(32px,5vw,46px);margin:8px 0 12px}
h2{font-size:24px;margin:30px 0 12px}
b,summary{font-weight:620}
p{margin:7px 0;color:#38465a;max-width:78ch}
p b{color:var(--ink);margin-right:.25em}
.note{white-space:pre-wrap}
aside{margin:22px 0;padding:20px 24px;background:var(--tint);border-radius:14px}
.blocked{background:#fff3ed;border-left:4px solid var(--warn)}
.blocked h2{color:var(--warn)}
aside h2{margin:5px 0 12px;font-size:clamp(21px,3vw,26px)}
aside>:first-child{margin-top:0}
aside>:last-child{margin-bottom:0}
.views{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:20px}
.views:not(:empty){margin:22px 0}
figure{margin:0;min-width:0}
figcaption{color:var(--muted);font-size:14px}
figcaption b{color:var(--ink);margin-right:.5em;font-size:16px}
img,article{display:block;width:100%;margin:8px 0;border-radius:12px}
article{padding:14px 20px;background:#f4f6f9}
article .spread{font-size:21px;letter-spacing:-.025em;margin-bottom:8px}
article span{font-size:14px;color:var(--blue);letter-spacing:normal}
.row{border-top:1px solid var(--line);padding:9px 0}
s{color:var(--muted)}
details{border-top:1px solid var(--line);scroll-margin-top:18px}
details[open]{padding-bottom:14px}
summary{padding:13px 0;cursor:pointer;min-height:48px;list-style:none}
summary::-webkit-details-marker{display:none}
summary:before{content:'';width:7px;height:7px;border:solid var(--muted);border-width:2px 2px 0 0;transform:rotate(45deg);margin:0 5px 0 2px}
details[open]>summary:before{transform:rotate(135deg)}
summary small{margin-left:auto;text-align:right}
summary:hover{color:var(--blue)}
ul{list-style:none;padding:0;margin:0}
li{margin:10px 0 16px}
li p{margin:2px 0}
pre{white-space:pre-wrap;font:13px/1.65 ui-monospace,Menlo,monospace;margin:0;background:#f6f8fb;padding:14px}
.diff{white-space:pre;overflow:auto;max-height:70vh;tab-size:4}
.add{color:#14563c;background:#ddf4e9}
.del{color:#813321;background:#ffe8e3}
.eyebrow{color:var(--blue);font-size:13px;letter-spacing:.055em;text-transform:uppercase}
.passed{color:#146247;font-weight:560}
p b.caution{color:#8d4216}
aside details{margin-top:12px}aside summary{min-height:44px;padding:8px 0;font-size:14px;color:var(--blue)}
aside details:not([open]){margin-bottom:-8px}
code{font:12px ui-monospace,monospace}
small{font-variant-numeric:tabular-nums}
nav a:after{content:'→';margin-left:10px;color:var(--muted)}
nav{gap:0 6px;color:var(--muted);margin:4px 0 14px}
a{display:inline-flex;align-items:center;min-height:44px;padding:0 4px;color:var(--blue);text-underline-offset:4px}
.failure{color:var(--warn);font-weight:620}
:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
:target>summary{background:var(--tint);box-shadow:inset 3px 0 var(--blue);padding-left:12px}
footer{margin-top:22px;padding-top:12px;border-top:1px solid var(--line)}
@media(max-width:520px){
  header{padding:14px 0}.status{margin-top:20px}
  aside{padding:16px}.spread small,summary small{font-size:13px}
  summary{gap:3px 8px}summary small{max-width:100%}
}
@media print{footer,nav{display:none}aside,figure,li{break-inside:avoid}.diff{white-space:pre-wrap;max-height:none}}
`
