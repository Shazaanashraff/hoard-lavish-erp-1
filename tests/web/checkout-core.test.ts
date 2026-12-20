import { describe, expect, it } from 'vitest';
import { normalizePhone, pickShippingRate, priceOrder, statusLabel, toLocalPhone, type PriceInput } from '../../web/lib/checkout-core';
import type { OfferRule } from '../../web/lib/offers-core';

const base: PriceInput = {
  lines: [{ productId: 'p1', groupId: 'g1', quantity: 2, unitPrice: 5000 }],
  offers: [],
  coupon: null,
  fulfilment: 'DELIVERY',
  district: 'Colombo',
  rates: [{ district: 'Colombo', fee: 350, freeOver: 15000 }, { district: null, fee: 500, freeOver: null }],
  additions: [],
  paymentMethod: 'COD',
  giftCardBalance: 0,
};

const bogo: OfferRule = {
  offerId: 'o1', name: 'Buy 1 Get 1', type: 'BUY_X_GET_Y', buyQty: 1, getQty: 1, discountPct: 100, amount: 0,
  bundleQty: 0, bundlePrice: 0, productIds: ['p1'], getProductIds: [], priority: 1,
};

describe('priceOrder', () => {
  it('plain order: subtotal + district shipping', () => {
    const r = priceOrder(base);
    expect(r.itemsSubtotal).toBe(10000);
    expect(r.shippingFee).toBe(350);
    expect(r.total).toBe(10350);
  });

  it('falls back to the default rate outside a listed district, free over the threshold', () => {
    expect(priceOrder({ ...base, district: 'Jaffna' }).shippingFee).toBe(500);
    expect(priceOrder({ ...base, lines: [{ ...base.lines[0], quantity: 4 }] }).shippingFee).toBe(0); // 20,000 ≥ 15,000
  });

  it('pick-up has no shipping', () => {
    expect(priceOrder({ ...base, fulfilment: 'PICKUP' }).total).toBe(10000);
  });

  it('applies the POS offers engine (buy 1 get 1 free halves the bill)', () => {
    const r = priceOrder({ ...base, offers: [bogo] });
    expect(r.offerDiscount).toBe(5000);
    expect(r.lines[0].offerDiscount).toBe(5000);
    expect(r.lines[0].offerId).toBe('o1');
    expect(r.total).toBe(5350);
  });

  it('percent coupon is taken after offers; spread over the lines', () => {
    const r = priceOrder({
      ...base,
      lines: [{ ...base.lines[0], quantity: 1 }, { productId: 'p2', groupId: 'g2', quantity: 1, unitPrice: 3000 }],
      coupon: { id: 'c1', code: 'SAVE10', type: 'PERCENT', value: 10, minSpend: 0, allowWithOffers: false },
    });
    expect(r.couponDiscount).toBe(800);
    expect(r.lines.reduce((s, l) => s + l.couponShare, 0)).toBeCloseTo(800, 2);
    expect(r.total).toBe(8000 - 800 + 350);
  });

  it('a coupon is refused with an offer unless the admin allowed stacking', () => {
    const coupon = { id: 'c1', code: 'X', type: 'FIXED' as const, value: 500, minSpend: 0, allowWithOffers: false };
    const refused = priceOrder({ ...base, offers: [bogo], coupon });
    expect(refused.couponRejected).toBe('NOT_WITH_OFFERS');
    expect(refused.couponDiscount).toBe(0);
    const allowed = priceOrder({ ...base, offers: [bogo], coupon: { ...coupon, allowWithOffers: true } });
    expect(allowed.couponRejected).toBeNull();
    expect(allowed.couponDiscount).toBe(500);
  });

  it('minimum spend and free-shipping coupons', () => {
    const c = { id: 'c', code: 'M', type: 'FIXED' as const, value: 100, minSpend: 20000, allowWithOffers: true };
    expect(priceOrder({ ...base, coupon: c }).couponRejected).toBe('MIN_SPEND');
    const free = priceOrder({ ...base, coupon: { ...c, type: 'FREE_SHIPPING', minSpend: 0 } });
    expect(free.shippingFee).toBe(0);
    expect(free.total).toBe(10000);
  });

  it('a fixed coupon never takes the bill below zero', () => {
    const r = priceOrder({ ...base, coupon: { id: 'c', code: 'BIG', type: 'FIXED', value: 99999, minSpend: 0, allowWithOffers: true } });
    expect(r.couponDiscount).toBe(10000);
    expect(r.total).toBe(350);
  });

  it('checkout additions only for the chosen payment method, on the amount after discounts and shipping', () => {
    const additions = [
      { id: 'a1', name: 'Card fee', type: 'PERCENT' as const, value: 3, paymentMethods: ['PayHere'] },
      { id: 'a2', name: 'Packing', type: 'FIXED' as const, value: 100, paymentMethods: null },
    ];
    const cod = priceOrder({ ...base, additions });
    expect(cod.additions.map(a => a.id)).toEqual(['a2']);
    expect(cod.total).toBe(10450);
    const card = priceOrder({ ...base, additions, paymentMethod: 'PayHere' });
    expect(card.additionsTotal).toBe(410.5); // 3% of 10,350 = 310.50, kept to the cent, + 100
  });

  it('gift card pays up to what is owed and no more', () => {
    expect(priceOrder({ ...base, giftCardBalance: 4000 }).total).toBe(6350);
    const all = priceOrder({ ...base, giftCardBalance: 50000 });
    expect(all.giftCardAmount).toBe(10350);
    expect(all.total).toBe(0);
  });

  it('ignores zero-quantity lines', () => {
    expect(priceOrder({ ...base, lines: [{ ...base.lines[0], quantity: 0 }] }).itemsSubtotal).toBe(0);
  });
});

describe('shipping rate choice', () => {
  it('matches the district case-insensitively, else the default', () => {
    const rates = base.rates;
    expect(pickShippingRate(rates, ' colombo ')?.fee).toBe(350);
    expect(pickShippingRate(rates, 'Galle')?.fee).toBe(500);
    expect(pickShippingRate([{ district: 'Colombo', fee: 1, freeOver: null }], 'Galle')).toBeNull();
  });
});

describe('phone numbers', () => {
  it('normalises the usual Sri Lankan spellings', () => {
    for (const raw of ['0771234567', '+94 77 123 4567', '94771234567', '771234567', '077-123-4567']) {
      expect(normalizePhone(raw)).toBe('94771234567');
    }
    expect(toLocalPhone('94771234567')).toBe('0771234567');
  });
  it('rejects landlines, short and foreign numbers', () => {
    for (const raw of ['', '0112345678', '12345', '+14155550123', '07712345678']) expect(normalizePhone(raw)).toBeNull();
  });
});

describe('status wording', () => {
  it('pick-up orders say "ready to collect"', () => {
    expect(statusLabel('READY', 'PICKUP')).toBe('Ready to collect');
    expect(statusLabel('READY', 'DELIVERY')).toBe('Ready to dispatch');
    expect(statusLabel('DISPATCHED', 'DELIVERY')).toBe('On its way');
  });
});
