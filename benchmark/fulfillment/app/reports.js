const { total } = require('./orders')
function dashboard(store, day) {
  return store.orders
    .filter((o) => o.placedAt.slice(0, 10) === day)
    .reduce((sum, o) => sum + total(o) - o.refunds.reduce((n, r) => n + r.cents, 0), 0)
}
function csv(store, day) {
  const sales = store.orders
    .filter((o) => new Date(o.placedAt).toISOString().startsWith(day))
    .reduce((n, o) => n + total(o), 0)
  return 'date,net_cents\n' + day + ',' + sales + '\n'
}
module.exports = { dashboard, csv }
