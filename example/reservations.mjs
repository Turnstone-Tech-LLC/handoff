// Only execute the trusted workshop fixture.
import { runInNewContext } from 'node:vm'

export const minimum = () => 'full'
export function build(files) {
  return JSON.parse(
    runInNewContext(
      `
    const module = {exports:{}}
    ${files['availability.js']}
    ;(function(check){
      const bookings=['confirmed','pending','cancelled'].map((status,i)=>({date:'fri',status,seats:i+1}))
      return JSON.stringify({
        empty:check(10,'fri',[]),
        held:check(10,'fri',bookings.slice(0,2)),
        other:check(10,'sat',bookings),
        mixed:check(10,'fri',bookings)
      })
    })(module.exports.availableSeats)`,
      {},
      { timeout: 500 },
    ),
  )
}
export const test = (m) => ({
  ok: m.empty === 10 && m.held === 7,
  detail: `Empty: ${m.empty}, after holds: ${m.held}`,
})
export const smoke = (m) => ({ ok: m.other === 10, detail: `Other date: ${m.other}` })
export const regression = (m) => ({
  ok: m.mixed === 7,
  reproduced: m.mixed === 4 && m.held === 7,
  detail: `Available after cancellation: ${m.mixed} (expected 7)`,
})
