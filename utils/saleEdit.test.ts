import { describe, it, expect } from 'vitest';
import type { CartItem, SalesRecord } from '../types';
import { billOnlyDiscount, buildEditedSale, editTotals, validateSaleEdit } from './saleEdit';

const line = (id: string, price: number, quantity: number, discount = 0, extra: Partial<CartItem> = {}): CartItem => ({
  id, name: id, price, quantity, discount, costPrice: price / 2, sku: id, category: '', brand: '', stock: 0, branchStock: {},
  minStockLevel: 0, description: '', size: '', color: '', ...extra,
} as CartItem);

const bill = (over: Partial<SalesRecord> = {}): SalesRecord => ({
  id: 's1', invoiceNumber: 'INV-1', date: '2026-12-05T14:00:00.000',
  items: [line('a', 1000, 2, 50), line('b', 500, 1)],
  subtotal: 2500, discount: 200, offerDiscount: 0, tax: 0, totalAmount: 2300, totalCost: 1250,
  paymentMethod: 'Card', branchId: 'br', branchName: 'Ethul Kotte', customerId: 'c1', customerName: 'Nimal', ...over,
});

describe('sale edit', () => {
  it('splits a saved discount into item and bill parts', () => {
    expect(billOnlyDiscount(bill())).toBe(100); // 200 total - 2 x 50 item discount
  });

  it('works out new totals from item and bill discounts', () => {
    const t = editTotals(bill(), { items: [line('a', 1000, 2, 100), line('b', 500, 1)], billDiscount: 150 });
    expect(t).toMatchObject({ subtotal: 2500, itemDiscount: 200, billDiscount: 150, discount: 350, total: 2150 });
  });

  it('never lets a discount take the total below zero', () => {
    const t = editTotals(bill(), { items: [line('b', 500, 1)], billDiscount: 9999 });
    expect(t.total).toBe(0);
    expect(t.discount).toBe(500);
  });

  it('keeps id, invoice number and date; sets method and split', () => {
    const s = buildEditedSale(bill(), {
      items: bill().items, billDiscount: 100, paymentMethod: 'Cash+Card', cashAmount: 1300, cardAmount: 1000, customerId: 'c1',
    }, []);
    expect(s).toMatchObject({ id: 's1', invoiceNumber: 'INV-1', date: '2026-12-05T14:00:00.000', totalAmount: 2300,
      paymentMethod: 'Cash+Card', cashAmount: 1300, cardAmount: 1000, customerName: 'Nimal' });
  });

  it('refuses a Cash+Card split that does not add up', () => {
    expect(validateSaleEdit(bill(), { items: bill().items, billDiscount: 100, paymentMethod: 'Cash+Card', cashAmount: 100, cardAmount: 100 }))
      .toMatch(/add up/);
  });

  it('offer bills: discount and method can change, items cannot', () => {
    const offer = bill({ offerDiscount: 500, discount: 0, totalAmount: 2000, items: [line('a', 1000, 2, 0, { offerDiscount: 500 }), line('b', 500, 1)] });
    expect(validateSaleEdit(offer, { items: [offer.items[0]], billDiscount: 0, paymentMethod: 'Card' })).toMatch(/offer/);
    const s = buildEditedSale(offer, { items: offer.items, billDiscount: 100, paymentMethod: 'COD' }, []);
    expect(s).toMatchObject({ totalAmount: 1900, discount: 100, offerDiscount: 500, paymentMethod: 'COD', cardAmount: 1900, cashAmount: 0 });
  });
});
