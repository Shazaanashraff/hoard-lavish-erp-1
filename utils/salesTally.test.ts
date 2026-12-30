import { describe, it, expect } from 'vitest';
import { tallySales } from './salesTally';

describe('tallySales', () => {
  it('full price less offers and discounts gives the bills; exchanges give the total', () => {
    const t = tallySales(
      [
        { totalAmount: 6000, subtotal: 10000, offerDiscount: 3000, discount: 1000, items: [{ quantity: 5 }] },
        { totalAmount: 2500, subtotal: 2500, offerDiscount: 0, discount: 0, items: [{ quantity: 1 }, { quantity: 1 }] },
      ],
      [
        { difference: -1500, returnedItems: [{ quantity: 1 } as any], newItems: [] },
        { difference: 0, returnedItems: [{ quantity: 2 } as any], newItems: [{ quantity: 2 } as any] },
      ],
    );
    expect(t).toMatchObject({ fullPrice: 12500, offers: 3000, discounts: 1000, bills: 8500, exchangesNet: -1500, total: 7000,
      billCount: 2, itemsOnBills: 7, itemsReturned: 3, itemsFromExchanges: 2 });
    expect(t.fullPrice - t.offers - t.discounts).toBe(t.bills);
  });
});
