function total(order) {
  if (order.status === 'cancelled') return 0
  return order.lines.reduce((sum, line) => sum + line.price * line.qty, 0)
}
function lookup(store, id) {
  const order = store.orders.find((o) => o.id === id)
  if (!order) throw Error('Unknown order')
  return order
}
function cancel(store, id) {
  const order = lookup(store, id)
  if (order.status !== 'paid' || order.refunds.length) throw Error('Cannot cancel')
  for (const line of order.lines) store.stock[line.sku] += line.qty
  order.status = 'cancelled'
}
module.exports = { total, lookup, cancel }
