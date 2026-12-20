/**
 * Pure checkout maths (no I/O), shared by the server action that prices an order and by the unit tests.
 * Order of operations (docs/map/website.md):
 *   list subtotal → offers → coupon → shipping → checkout additions → gift card → amount to pay.
 * The browser never sends prices: the server rebuilds every number below from the database.
 */
import { evaluateOffers, spreadAmount, type OfferEvaluation, type OfferRule } from './offers-core';

export type PaymentMethod = 'COD' | 'Online Transfer' | 'PayHere' | 'Koko' | 'MintPay';
export type Fulfilment = 'DELIVERY' | 'PICKUP';

export interface PriceLine {
  productId: string;
  groupId: string | null;
  quantity: number;
  /** Website price of one unit. */
  unitPrice: number;
}

export interface CouponRule {
  id: string;
  code: string | null;
  type: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
  value: number;
  minSpend: number;
  allowWithOffers: boolean;
}

export interface ShippingRate {
  district: string | null; // null = everywhere else
  fee: number;
  freeOver: number | null;
}

export interface Addition {
  id: string;
  name: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  paymentMethods: string[] | null; // null = every method
}

export interface PriceInput {
  lines: PriceLine[];
  offers: OfferRule[];
  coupon: CouponRule | null;
  fulfilment: Fulfilment;
  district: string;
  rates: ShippingRate[];
  additions: Addition[];
  paymentMethod: PaymentMethod;
  /** Balance of a valid gift card the shopper chose to use (0 = none). */
  giftCardBalance: number;
}

export interface PricedLine extends PriceLine {
  lineTotal: number;
  offerDiscount: number;
  offerId: string | null;
  couponShare: number;
}

export interface PriceResult {
  lines: PricedLine[];
  itemsSubtotal: number;
  offerDiscount: number;
  appliedOffers: OfferEvaluation['applied'];
  couponDiscount: number;
  couponRejected: 'MIN_SPEND' | 'NOT_WITH_OFFERS' | null;
  shippingFee: number;
  additions: Array<{ id: string; name: string; type: string; value: number; amount: number }>;
  additionsTotal: number;
  giftCardAmount: number;
  total: number;
}

const cents = (n: number) => Math.round((Number(n) || 0) * 100);
const money = (c: number) => c / 100;

/** The cheapest matching shipping rate for a district: exact district first, else the default rate. */
export function pickShippingRate(rates: ShippingRate[], district: string): ShippingRate | null {
  const d = district.trim().toLowerCase();
  return (
    rates.find(r => r.district && r.district.trim().toLowerCase() === d) ??
    rates.find(r => !r.district) ??
    null
  );
}

export function priceOrder(input: PriceInput): PriceResult {
  const lines = input.lines.filter(l => l.quantity > 0);
  const itemsSubtotalC = lines.reduce((s, l) => s + cents(l.unitPrice) * l.quantity, 0);

  const evalResult = evaluateOffers(
    lines.map(l => ({ id: l.productId, price: l.unitPrice, quantity: l.quantity })),
    input.offers,
  );
  const offerC = cents(evalResult.total);
  const afterOffersC = itemsSubtotalC - offerC;

  // Coupon
  let couponC = 0;
  let couponRejected: PriceResult['couponRejected'] = null;
  let freeShipping = false;
  const c = input.coupon;
  if (c) {
    if (afterOffersC < cents(c.minSpend)) couponRejected = 'MIN_SPEND';
    else if (offerC > 0 && !c.allowWithOffers) couponRejected = 'NOT_WITH_OFFERS';
    else if (c.type === 'FREE_SHIPPING') freeShipping = true;
    else if (c.type === 'PERCENT') couponC = Math.round((afterOffersC * Math.min(100, Math.max(0, c.value))) / 100);
    else couponC = Math.min(afterOffersC, cents(c.value));
  }
  const afterCouponC = afterOffersC - couponC;

  // Shipping (on the amount after discounts)
  let shippingC = 0;
  if (input.fulfilment === 'DELIVERY') {
    const rate = pickShippingRate(input.rates, input.district);
    if (rate) {
      const freeByAmount = rate.freeOver !== null && afterCouponC >= cents(rate.freeOver);
      shippingC = freeByAmount || freeShipping ? 0 : cents(rate.fee);
    }
  }

  // Checkout additions apply to what the shopper pays before any gift card.
  const baseC = afterCouponC + shippingC;
  const additions = input.additions
    .filter(a => !a.paymentMethods || a.paymentMethods.length === 0 || a.paymentMethods.includes(input.paymentMethod))
    .map(a => ({
      id: a.id,
      name: a.name,
      type: a.type,
      value: a.value,
      amountC: a.type === 'PERCENT' ? Math.round((baseC * a.value) / 100) : cents(a.value),
    }));
  const additionsC = additions.reduce((s, a) => s + a.amountC, 0);

  const payableC = baseC + additionsC;
  const giftC = Math.min(cents(input.giftCardBalance), payableC);
  const totalC = payableC - giftC;

  // Per-line figures for the order rows (offer share exact; coupon spread by remaining line value).
  const lineValues = lines.map(l => {
    const e = evalResult.lines[l.productId];
    return money(cents(l.unitPrice) * l.quantity - cents(e?.offerDiscount ?? 0));
  });
  const shares = couponC > 0 ? spreadAmount(money(couponC), lineValues) : lines.map(() => 0);

  return {
    lines: lines.map((l, i) => ({
      ...l,
      lineTotal: money(cents(l.unitPrice) * l.quantity),
      offerDiscount: evalResult.lines[l.productId]?.offerDiscount ?? 0,
      offerId: evalResult.lines[l.productId]?.offerId ?? null,
      couponShare: shares[i],
    })),
    itemsSubtotal: money(itemsSubtotalC),
    offerDiscount: money(offerC),
    appliedOffers: evalResult.applied,
    couponDiscount: money(couponC),
    couponRejected,
    shippingFee: money(shippingC),
    additions: additions.map(a => ({ id: a.id, name: a.name, type: a.type, value: a.value, amount: money(a.amountC) })),
    additionsTotal: money(additionsC),
    giftCardAmount: money(giftC),
    total: money(totalC),
  };
}

/** Sri Lankan mobile → "94771234567", or null when it can't be one. Accepts 077…, +9477…, 9477…, 77…. */
export function normalizePhone(raw: string): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  let national: string;
  if (digits.startsWith('94') && digits.length === 11) national = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 10) national = digits.slice(1);
  else if (digits.length === 9) national = digits;
  else return null;
  return /^7\d{8}$/.test(national) ? `94${national}` : null;
}

/** The form the POS stores in `customers.phone`: 0771234567. */
export const toLocalPhone = (normalized: string): string => `0${normalized.slice(2)}`;

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  COD: 'Cash on delivery',
  'Online Transfer': 'Bank transfer',
  PayHere: 'Card (PayHere)',
  Koko: 'Koko',
  MintPay: 'MintPay',
};

/** What a shopper may see about an order's progress (no staff notes, no costs). */
export const STATUS_STEPS = ['PLACED', 'CONFIRMED', 'PACKING', 'READY', 'DISPATCHED', 'DELIVERED'] as const;
export function statusLabel(status: string, fulfilment: Fulfilment): string {
  switch (status) {
    case 'PENDING_PAYMENT': return 'Waiting for payment';
    case 'PLACED': return 'Order received';
    case 'CONFIRMED': return 'Confirmed';
    case 'PACKING': return 'Being packed';
    case 'READY': return fulfilment === 'PICKUP' ? 'Ready to collect' : 'Ready to dispatch';
    case 'DISPATCHED': return 'On its way';
    case 'DELIVERED': return 'Delivered';
    case 'COLLECTED': return 'Collected';
    case 'CANCELLED': return 'Cancelled';
    case 'FAILED_DELIVERY': return 'Delivery failed';
    case 'RETURNED': return 'Returned';
    case 'REFUNDED': return 'Refunded';
    default: return status;
  }
}
