// Trusted demo code only. node:vm is NOT a security boundary.
import vm from 'node:vm'
const expected = ['Book the studio', 'Send proofs', 'Collect prints'].map((title, i) => ({
  title,
  done: i === 1,
}))
const unfinished = expected.filter((item) => !item.done)
const matches = (rows, want) =>
  rows.length === want.length &&
  want.every(({ title, done }, i) => rows[i]?.title === title && rows[i].done === done)

export function minimum(paths) {
  if (paths.every((x) => x === 'README.md')) return 'none'
  return paths.some((x) => x !== 'list.js') ? 'light' : 'test-only'
}
export function build(files) {
  // Keep calls into candidate functions and serialization inside the same timeout.
  const program =
    files['list.js'] +
    `
  ;(()=>{
    const items=${JSON.stringify(expected)}
    const toggled=items.map(item=>({...item}))
    toggled[0].done=true
    const after=visible(toggled,true).map(item=>item.title)
    toggled[0].done=false
    const reopened=visible(toggled,true).map(item=>item.title)
    return JSON.stringify({label,count:remaining(items),all:visible(items,false),
      active:visible(items,true),after,reopened,
      completedCount:remaining(items.map(item=>({...item,done:true})))})
  })()`
  return JSON.parse(vm.runInNewContext(program, {}, { timeout: 500 }))
}
export function test(x) {
  return { ok: x.count === 2, detail: 'Remaining: ' + x.count + ' / expected 2' }
}
export function smoke(x, { expectedLabel } = {}) {
  const labelOK = expectedLabel === undefined ? !!x.label : x.label === expectedLabel
  const detail =
    x.label +
    (expectedLabel ? ' (expected ' + expectedLabel + ')' : '') +
    ' · All shows ' +
    x.all.map((y) => y.title).join(', ')
  return {
    ok: labelOK && matches(x.all, expected),
    detail,
    view: { title: x.label, filter: 'All', items: x.all },
  }
}
export function acceptance(x) {
  return {
    ok: x.completedCount === 0,
    detail: 'Remaining after completing all tasks: ' + x.completedCount + ' / expected 0',
  }
}
export function regression(x) {
  const rows = x.active.map((y) => y.title)
  const transitions =
    JSON.stringify(x.after) === JSON.stringify(['Collect prints']) &&
    JSON.stringify(x.reopened) === JSON.stringify(unfinished.map((item) => item.title))
  return {
    ok: matches(x.active, unfinished) && transitions,
    reproduced: matches(x.active, expected) && matches(x.all, expected),
    detail:
      'Active shows ' +
      rows.join(', ') +
      ' · Model after completion: ' +
      x.after.join(', ') +
      ' · Reopened: ' +
      x.reopened.join(', '),
    view: { title: x.label, filter: 'Active', items: x.active },
  }
}
