module.exports = () => ({
  stock: { tea: 5, mug: 2 },
  orders: [
    {
      id: 'a',
      status: 'paid',
      placedAt: '2026-01-15T18:00:00Z',
      lines: [
        { sku: 'tea', qty: 3, price: 250 },
        { sku: 'mug', qty: 1, price: 500 },
      ],
      refunds: [],
    },
    {
      id: 'b',
      status: 'shipped',
      placedAt: '2026-01-14T17:00:00Z',
      lines: [{ sku: 'tea', qty: 2, price: 250 }],
      refunds: [],
    },
  ],
})
