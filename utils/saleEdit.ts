import type { CartItem, Customer, SalesRecord } from '../types';
import { calculateCartTotals } from './cart';

export type PaymentMethod = SalesRecord['paymentMethod'];

/** The payment methods the till takes, in the order the POS shows them. */
export const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Card', 'Cash+Card', 'COD', 'PayHere', 'Online Transfer', 'MintPay'];

/** What the Edit bill window can change. */
export interface SaleEdit {
  /** Lines with quantity and per-unit item discount (`discount`). */
  items: CartItem[];
  /** Discount on the whole bill, on top of item discounts (an amount, not a percent). */
  billDiscount: number;
  paymentMethod: PaymentMethod;
  /** Only for Cash+Card. */
  cashAmount?: number;
  cardAmount?: number;
  customerId?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Item discounts on a bill: per-unit discount × quantity, never more than the line's price. */
export const itemDiscountTotal = (items: CartItem[]): number =>
  round2(items.reduce((sum, i) => sum + Math.min(Math.max(0, i.discount || 0), i.price) * i.quantity, 0));

/**
 * The bill-level part of a saved bill's discount. `sale.discount` stores item and
 * bill discounts together (offers are separate), so the bill part is what's left
 * after the item discounts.
 */
export const billOnlyDiscount = (sale: Pick<SalesRecord, 'discount' | 'items'>): number =>
  round2(Math.max(0, (sale.discount || 0) - itemDiscountTotal(sale.items)));

/** True when a bill used an offer: its lines are then fixed (the offer price depends on them). */
export const linesLocked = (sale: Pick<SalesRecord, 'offerDiscount'>): boolean => (sale.offerDiscount ?? 0) > 0;

/** The totals an edit gives, without changing anything. Offers stay as sold. */
export function editTotals(sale: Pick<SalesRecord, 'offerDiscount'>, edit: Pick<SaleEdit, 'items' | 'billDiscount'>) {
  const items = edit.items.map(i => ({ ...i, discount: Math.min(Math.max(0, i.discount || 0), i.price) }));
  const itemDiscount = itemDiscountTotal(items);
  const offer = sale.offerDiscount ?? 0;
  const t = calculateCartTotals(items, itemDiscount + Math.max(0, edit.billDiscount || 0), 0, offer);
  return {
    items,
    subtotal: round2(t.subtotal),
    offerDiscount: round2(t.offerDiscount),
    itemDiscount,
    billDiscount: round2(Math.max(0, t.discount - itemDiscount)),
    discount: round2(t.discount),
    tax: t.tax,
    total: round2(t.total),
    totalCost: round2(t.totalCost),
  };
}

/** Why an edit can't be saved, or null when it can. */
export function validateSaleEdit(sale: SalesRecord, edit: SaleEdit): string | null {
  if (edit.items.length === 0) return 'A bill needs at least one item.';
  if (edit.items.some(i => !Number.isInteger(i.quantity) || i.quantity < 1)) return 'Each item needs a quantity of 1 or more.';
  if ((edit.billDiscount || 0) < 0 || edit.items.some(i => (i.discount || 0) < 0)) return 'Discounts cannot be negative.';
  if (linesLocked(sale)) {
    const key = (items: CartItem[]) => items.map(i => `${i.id}:${i.quantity}`).sort().join(',');
    if (key(sale.items) !== key(edit.items)) return 'This bill used an offer, so its items can’t be changed. Discount and payment method can.';
  }
  const { total } = editTotals(sale, edit);
  if (edit.paymentMethod === 'Cash+Card') {
    const cash = edit.cashAmount ?? 0;
    const card = edit.cardAmount ?? 0;
    if (cash < 0 || card < 0) return 'Cash and card amounts cannot be negative.';
    if (Math.abs(cash + card - total) > 0.01) return `Cash + card must add up to the bill total.`;
  }
  return null;
}

/** The saved bill after an edit: same id, invoice number, date and branch. */
export function buildEditedSale(sale: SalesRecord, edit: SaleEdit, customers: Pick<Customer, 'id' | 'name'>[]): SalesRecord {
  const problem = validateSaleEdit(sale, edit);
  if (problem) throw new Error(problem);
  const t = editTotals(sale, edit);
  const customer = customers.find(c => c.id === edit.customerId);
  const split = edit.paymentMethod === 'Cash+Card';
  return {
    ...sale,
    items: t.items,
    subtotal: t.subtotal,
    discount: t.discount,
    tax: t.tax,
    totalAmount: t.total,
    totalCost: t.totalCost,
    paymentMethod: edit.paymentMethod,
    cashAmount: split ? edit.cashAmount ?? 0 : edit.paymentMethod === 'Cash' ? t.total : 0,
    cardAmount: split ? edit.cardAmount ?? 0 : edit.paymentMethod === 'Cash' ? 0 : t.total,
    customerId: edit.customerId,
    customerName: customer ? customer.name : edit.customerId === sale.customerId ? sale.customerName : undefined,
  };
}
