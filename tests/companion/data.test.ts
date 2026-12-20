// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import * as data from '../../companion/js/data.js';

const at = (h: number) => {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  return d.toISOString();
};
const raw = () => ({
  fullAt: Date.now(),
  stockAt: Date.now(),
  missing: [],
  branches: [
    { id: 'b1', name: 'Ethul Kotte', address: 'A', phone: '1' },
    { id: 'b2', name: 'Mount Lavinia', address: 'B', phone: '2' },
  ],
  settings: [{ store_name: 'Hoard Lavish', tax_rate: 0 }],
  products: [
    { id: 'p1', name: 'NT CHINO PANT — Black / 32', category: 'Pants', price: 5990, cost_price: 2500, min_stock_level: 2, color: 'Black', size: '32' },
    { id: 'p2', name: 'NT CHINO PANT — Black / 34', category: 'Pants', price: 5990, cost_price: 2500, min_stock_level: 2, color: 'Black', size: '34' },
  ],
  stock: [
    { product_id: 'p1', branch_id: 'b1', quantity: 5 },
    { product_id: 'p1', branch_id: 'b2', quantity: 1 },
    { product_id: 'p2', branch_id: 'b1', quantity: 0 },
  ],
  sales: [
    {
      id: 's1', invoice_number: 'INV-1', date: at(11), subtotal: 11980, discount: 990, offer_discount: 1000,
      tax: 0, total_amount: 9990, total_cost: 5000, payment_method: 'Cash+Card', cash_amount: 4000, card_amount: 5990,
      branch_id: 'b1', branch_name: 'Ethul Kotte', applied_offers: [],
      sale_items: [
        { id: 'i1', product_id: 'p1', product_name: 'NT CHINO PANT — Black / 32', quantity: 1, price: 5990, cost_price: 2500, discount: 990, offer_discount: 0 },
        { id: 'i2', product_id: 'p2', product_name: 'NT CHINO PANT — Black / 34', quantity: 1, price: 5990, cost_price: 2500, discount: 0, offer_discount: 1000 },
      ],
    },
    {
      id: 's2', invoice_number: 'INV-2', date: at(12), subtotal: 5990, discount: 0, offer_discount: 0, tax: 0,
      total_amount: 5990, total_cost: 2500, payment_method: 'COD', branch_id: 'b2', branch_name: 'Mount Lavinia',
      sale_items: [{ id: 'i3', product_id: 'p1', product_name: 'NT CHINO PANT — Black / 32', quantity: 1, price: 5990, cost_price: 2500, discount: 0, offer_discount: 0 }],
    },
  ],
  exchanges: [
    {
      id: 'e1', exchange_number: 'EXC-1', date: at(13), difference: -500, payment_method: 'Cash', refund_method: 'Card',
      returned_total: 5990, new_total: 5490, branch_id: 'b1', branch_name: 'Ethul Kotte', exchange_items: [],
    },
  ],
  expenses: [{ id: 'x1', description: 'Tea', amount: 300, category: 'Staff', date: at(10), branch_id: 'b1', payment_method: 'Cash' }],
});

describe('companion data model', () => {
  it('allocate splits exactly and in proportion', () => {
    expect(data.allocate(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(data.allocate(999000, [500000, 499000]).reduce((a: number, b: number) => a + b, 0)).toBe(999000);
    expect(data.allocate(100, [0, 0])).toEqual([50, 50]);
  });

  it('baseName folds variants together', () => {
    expect(data.baseName('NT CHINO PANT — Black / 32')).toBe('NT CHINO PANT');
    expect(data.baseName('HOARD TEE - XL')).toBe('HOARD TEE');
  });

  it('net sales = sale totals + exchange differences, profit = net − cost', () => {
    data.setBranch('all');
    data.applyRaw(raw());
    const s = data.daySummary(data.TODAY);
    expect(s.orders).toBe(2);
    expect(s.exchanges).toBe(1);
    expect(s.salesNet).toBe(1598000);
    expect(s.net).toBe(1598000 - 50000);
    expect(s.cost).toBe(750000);
    expect(s.profit).toBe(1548000 - 750000);
    // Cash+Card split by stored amounts; the refund lands on its refund method
    expect(s.byMethod.cash).toBe(400000);
    expect(s.byMethod.card).toBe(599000 - 50000);
    expect(s.byMethod.cod).toBe(599000);
  });

  it('bill lines carry their share of the bill total', () => {
    data.applyRaw(raw());
    const b = data.findBill('INV-1');
    expect(b.lines.reduce((a: number, l: { net: number }) => a + l.net, 0)).toBe(999000);
    expect(b.lines[0].net).toBe(500000); // 5990 − 990
    expect(b.lines[1].net).toBe(499000); // 5990 − 1000 offer
  });

  it('branch filter narrows sales, expenses and stock', () => {
    data.applyRaw(raw());
    data.setBranch('b2');
    expect(data.daySummary(data.TODAY).net).toBe(599000);
    expect(data.expenseSummary([data.TODAY]).total).toBe(0);
    expect(data.stockTotals().units).toBe(1);
    data.setBranch('b1');
    expect(data.stockTotals()).toMatchObject({ units: 5, out: 1 });
    expect(data.expenseSummary([data.TODAY]).total).toBe(30000);
    data.setBranch('all');
    expect(data.stockTotals().units).toBe(6);
  });
});
