import type { ExchangeRecord } from '../types';

/** A bill as the reports read it (fetchSalesSummary with `extended`). */
export interface TallyBill {
  totalAmount: number;
  subtotal?: number;
  discount?: number;
  offerDiscount?: number;
  items?: { quantity: number }[];
}

export interface SalesTally {
  /** Every item sold at its shelf price (price × quantity). */
  fullPrice: number;
  offers: number;
  /** Item and bill discounts typed at the till. */
  discounts: number;
  /** What the bills came to: fullPrice − offers − discounts. */
  bills: number;
  /** Returns and exchanges: money back is negative, extra paid is positive. */
  exchangesNet: number;
  /** bills + exchangesNet: the report's Total Sales. */
  total: number;
  billCount: number;
  itemsOnBills: number;
  /** Items given out in exchanges (counted as sold). */
  itemsFromExchanges: number;
  itemsReturned: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * How a period's Total Sales is made up, so it can be checked against the items
 * sold: shelf price of every item, less offers, less discounts, gives the bills;
 * returns and exchanges then move it to the total.
 */
export function tallySales(bills: TallyBill[], exchanges: Pick<ExchangeRecord, 'difference' | 'newItems' | 'returnedItems'>[]): SalesTally {
  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
  const billsTotal = sum(bills, b => b.totalAmount);
  const offers = sum(bills, b => b.offerDiscount ?? 0);
  const discounts = sum(bills, b => b.discount ?? 0);
  // Older rows without a subtotal: work it back from the total.
  const fullPrice = sum(bills, b => b.subtotal ?? (b.totalAmount + (b.discount ?? 0) + (b.offerDiscount ?? 0)));
  const exchangesNet = sum(exchanges, e => e.difference);
  return {
    fullPrice: r2(fullPrice),
    offers: r2(offers),
    discounts: r2(discounts),
    bills: r2(billsTotal),
    exchangesNet: r2(exchangesNet),
    total: r2(billsTotal + exchangesNet),
    billCount: bills.length,
    itemsOnBills: sum(bills, b => sum(b.items ?? [], i => i.quantity)),
    itemsFromExchanges: sum(exchanges, e => sum(e.newItems ?? [], i => i.quantity)),
    itemsReturned: sum(exchanges, e => sum(e.returnedItems ?? [], i => i.quantity)),
  };
}
