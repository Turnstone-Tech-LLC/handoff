const test = require('node:test')
const assert = require('node:assert/strict')
const sample = require('./sample')
const api = require('./index')
test('full cancellation restores stock', () => {
  const s = sample()
  api.cancel(s, 'a')
  assert.deepEqual(s.stock, { tea: 8, mug: 3 })
  assert.deepEqual(api.packing(s), [])
})
test('refund reduces daily revenue', () => {
  const s = sample()
  assert.equal(api.refund(s, { orderId: 'a', eventId: 'x', at: '2026-01-15T19:00:00Z', cents: 50 }), true)
  assert.equal(api.dashboard(s, '2026-01-15'), 1200)
})
test('export header and cents', () => {
  assert.equal(api.csv(sample(), '2026-01-15'), 'date,net_cents\n2026-01-15,1250\n')
})
