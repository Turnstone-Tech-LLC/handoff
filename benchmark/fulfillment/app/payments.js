const { lookup, total } = require('./orders')
function refund(store, { orderId, eventId, cents, at }) {
  const order = lookup(store, orderId)
  if (!Number.isInteger(cents) || cents < 1) throw Error('Invalid refund')
  const refunded = order.refunds.reduce((sum, r) => sum + r.cents, 0)
  if (refunded + cents > total(order)) throw Error('Overpayment')
  if (order.refunds.at(-1)?.at === at) return false
  order.refunds.push({ eventId, cents, at })
  return true
}
module.exports = { refund }
