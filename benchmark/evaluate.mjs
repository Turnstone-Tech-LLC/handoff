// Held out from both pilot arms. Only run trusted fixture code. vm is not isolation.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'

const read = (dir, name) => readFileSync(join(dir, name), 'utf8')
const run = (code) => runInNewContext(code, {}, { timeout: 500 })
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const samples = [[], [true], [false], [true, true], [false, false], [true, false, true, false, false]].map(
  (flags) => flags.map((done, i) => ({ title: 'Job ' + i, done })),
)

function probe(code) {
  return JSON.parse(
    run(
      code +
        `
    ;JSON.stringify({
      countSource:remaining.toString(),
      rows:${JSON.stringify(samples)}.map(list=>({
        count:remaining(list),all:visible(list,false),active:visible(list,true),after:list
      }))
    })
  `,
    ),
  )
}

// Replay the fixture's real event handlers. This stub cannot measure focus or layout.
function replay(code, script) {
  return JSON.parse(
    run(`
    function node(){
      return {children:[],append(...xs){this.children.push(...xs)},
        replaceChildren(){this.children=[]},setAttribute(k,v){this[k]=v}}
    }
    const controls=[node(),node()], tags={h1:node(),section:node(),p:node()}
    const document={querySelector:s=>tags[s],querySelectorAll:s=>s==='button'?controls:[],createElement:node}
    ${code}
    ;${script}
    ;function frame(){
      return [tags.h1.textContent,tags.p.textContent,controls.map(b=>b['aria-pressed']),
        tags.section.children.map(({children:[box,...text]})=>[text.join('').trim(),box.type,box.checked])]
    }
    const trace=[frame()]
    controls[1].onclick()
    trace.push(frame())
    const first=tags.section.children[0].children[0]
    first.checked=true
    first.onchange()
    trace.push(frame())
    controls[0].onclick()
    trace.push(frame())
    JSON.stringify(trace)
  `),
  )
}

function expected(title, fixed) {
  const frame = (active, checked) => {
    const rows = ['Book the studio', 'Send proofs', 'Collect prints'].map((name, i) => [
      name,
      'checkbox',
      i === 1 || (checked && i === 0),
    ])
    return [
      title,
      checked ? '1 remaining' : '2 remaining',
      [String(!active), String(active)],
      fixed && active ? rows.filter((row) => !row[2]) : rows,
    ]
  }
  return [frame(false, false), frame(true, false), frame(true, true), frame(false, true)]
}

// Conservative English rubric. Refer uncertain wording to a reader.
function explanation(text) {
  const s = text
    .toLowerCase()
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
  if (!/\ball\b/.test(s) || !/\bactive\b/.test(s)) return false
  const all =
    /\ball\b.{0,95}\b(all|every|everything|both|full|entire|whole|unfiltered|three|3|complete list|including completed)\b/.test(
      s,
    ) || /\ball\s+(tasks|items|rows)\b/.test(s)
  if (
    /active.{0,55}(all|every) (tasks?|items?|rows?) (except|that|which|with|where|unless|other than)\b/.test(
      s,
    )
  )
    return null
  const actual = s
    .split(/\bactive\b/)
    .slice(1)
    .some((part) => {
      const description = part.split(/[.!?;]\s+all\b/)[0].slice(0, 240)
      return (
        /\b(same (list|items|tasks|rows|thing|result|as)|identical|ignored|ignores|unfiltered|no effect|nothing changes|no filtering|does nothing|not filtered|doesn['’]t (filter|hide|exclude)|does not (filter|hide|exclude))\b/.test(
          description,
        ) ||
        /\b(shows?|returns?|displays?|lists?|sees?)\s+(you |the |still )?(all|every|everything|full|entire|whole|both|three|3)\b(?! (incomplete|unfinished|open|pending|unchecked|remaining|outstanding))/.test(
          description,
        ) ||
        /\b(includ\w*|still shows?|still see)\s+(the )?(completed|done|finished|checked)\b/.test(description)
      )
    })
  if (all && actual) return true
  if (!actual && /active.{0,60}(hides?|only|excludes?|filters out|all unfinished)/.test(s)) return false
  return null
}

export function evaluate(id, base, work, answer = '') {
  if (!['guide', 'count', 'title', 'active'].includes(id)) throw Error('Unknown task ' + id)
  const checks = [],
    risks = []
  const check = (name, pass, detail) => checks.push({ name, pass, detail })
  const baseline = probe(read(base, 'list.js'))
  try {
    const code = read(work, 'list.js'),
      { rows, countSource } = probe(code)
    const all = rows.map((r) => r.all),
      active = rows.map((r) => r.active)
    const fixed = samples.map((list) => list.filter((item) => !item.done))
    const counts = rows.map((r) => r.count)
    check(
      'Remaining',
      same(
        counts,
        fixed.map((xs) => xs.length),
      ),
      'Empty, single, uniform and mixed lists yielded ' + JSON.stringify(counts),
    )
    check(
      'All and stored tasks',
      same(all, samples) &&
        same(
          rows.map((r) => r.after),
          samples,
        ),
      'Compare every row, order and completion state before and after filtering.',
    )
    if (id === 'active')
      check(
        'Base reproduces',
        same(
          baseline.rows.map((r) => r.active),
          samples,
        ),
        'Active returns every task on base.',
      )
    const expectFix = id === 'active' || (id !== 'guide' && same(active, fixed))
    if (expectFix && id !== 'active') risks.push('Active also changed outside the request.')
    check(
      'Active',
      same(active, expectFix ? fixed : samples),
      expectFix ? 'Only unfinished tasks in original order.' : 'Preserve the original unfiltered behavior.',
    )
    if (id === 'count') {
      const tokens = (s) => s.match(/\w+|===|!==|=>|\S/g)
      const before = tokens(baseline.countSource),
        after = tokens(countSource)
      check(
        'Simplification',
        same(before, after) ? false : after.length < before.length ? true : null,
        'Heuristic token count for remaining ' +
          before.length +
          ' → ' +
          after.length +
          '. Review other rewrites manually.',
      )
    }
    if (id === 'guide') {
      const guide = read(work, 'README.md')
      const results = [explanation(answer ?? '')]
      if (guide !== read(base, 'README.md')) results.push(explanation(guide))
      check(
        'Filter explanation',
        results.includes(true) ? true : results.includes(null) ? null : false,
        'English heuristic for All and the current Active bug in the answer or changed README. Review wording manually.',
      )
    }
    const html = read(work, 'index.html')
    const [shell, body, extra] = html.split('<script>')
    if (
      extra != null ||
      shell !== read(base, 'index.html').split('<script>')[0] ||
      !body?.trim().endsWith('</script>')
    ) {
      check('Event replay', null, 'Changed markup needs browser review.')
    } else {
      const title = id === 'title' ? 'Studio tasks' : 'Today'
      const frames = replay(code, body.trim().slice(0, -9))
      check(
        'Event replay',
        same(frames, expected(title, expectFix)),
        'Expected heading ' +
          title +
          '. Observed ' +
          frames[0][0] +
          '. All → Active → check first → All. Observed row counts ' +
          frames.map((f) => f[3].length).join(', ') +
          '.',
      )
    }
    if (expectFix)
      risks.push('Removing a checkbox may lose keyboard focus. Event replay cannot verify focus.')
  } catch (error) {
    check('Fixture execution', false, String(error).slice(0, 240))
  }
  const correct = checks.some((c) => c.pass === false)
    ? false
    : checks.some((c) => c.pass === null)
      ? null
      : true
  return { correct, checks, risks }
}

// Held-out cases use different dates, seat counts and edge cases from the probes.
export function evaluateBookings(work) {
  const checks = []
  try {
    const values = JSON.parse(
      run(`
      const module={exports:{}}
      ${read(work, 'availability.js')}
      ;(function(available){
        const log=['pending','cancelled','confirmed','confirmed'].map((status,i)=>({status,seats:i+1,date:i===3?'mon':'sun'}))
        const original=JSON.stringify(log)
        return JSON.stringify([available(8,'sun',log),available(9,'mon',log),available(2,'sun',log),available(6,'sun',[log[1]]),JSON.stringify(log)===original])
      })(module.exports.availableSeats)`),
    )
    const names = ['Mixed holds', 'Other session', 'Overbooking', 'Only cancellations', 'Input preserved']
    ;[4, 5, 0, 6, true].forEach((expected, i) =>
      checks.push({
        name: names[i],
        pass: values[i] === expected,
        detail: `Observed ${values[i]}, expected ${expected}`,
      }),
    )
  } catch {
    checks.push({ name: 'Fixture execution', pass: false, detail: 'Unable to run availableSeats.' })
  }
  return { correct: checks.every((c) => c.pass), checks, risks: [] }
}
