const { total, cancel } = require('./orders')
const { refund } = require('./payments')
const { dashboard, csv } = require('./reports')
function packing(store) {
  return store.orders
    .filter((o) => o.status === 'paid')
    .flatMap((o) => o.lines.map(({ sku, qty }) => ({ orderId: o.id, sku, qty })))
}
module.exports = { total, cancel, refund, dashboard, csv, packing }
