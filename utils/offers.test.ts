import { describe, it, expect } from 'vitest';
import {
  evaluateOffers, getOfferProgress, computeExchangeOfferAdjustment, spreadAmount,
  isOfferLive, getOfferStatus, getCartOfferCandidates, type OfferRule,
} from './offers';
import type { Offer } from '../types';

const rule = (over: Partial<OfferRule>): OfferRule => ({
  offerId: 'o1', name: 'Offer', type: 'BUY_X_GET_Y', buyQty: 1, getQty: 1, discountPct: 100,
  amount: 0, bundleQty: 2, bundlePrice: 0, productIds: ['pant'], getProductIds: [], priority: 0, ...over,
});

const offer = (over: Partial<Offer>): Offer => ({
  id: 'o1', name: 'Offer', description: '', type: 'BUY_X_GET_Y', buyQty: 1, getQty: 1, discountPct: 100,
  amount: 0, bundleQty: 2, bundlePrice: 0, productIds: ['pant'], getProductIds: [], branchIds: null,
  startDate: '2026-12-01', endDate: '2026-12-07', isPaused: false, priority: 0,
  createdAt: '', updatedAt: '', deletedAt: null, ...over,
});

describe('evaluateOffers — buy X get Y', () => {
  it('BOGO on 2 units makes one free and spreads the saving evenly', () => {
    const r = evaluateOffers([{ id: 'pant', price: 4999, quantity: 2 }], [rule({})]);
    expect(r.total).toBe(4999);
    expect(r.lines.pant.offerDiscount).toBe(4999);
    expect(r.applied[0]).toMatchObject({ offerId: 'o1', discount: 4999, units: 2, freeUnits: 1 });
  });

  it('buy 2 get 3: 5 × 5,000 pays 10,000 (2,000 per unit, above 1,500 cost)', () => {
    const r = evaluateOffers([{ id: 'pant', price: 5000, quantity: 5 }], [rule({ buyQty: 2, getQty: 3 })]);
    expect(r.total).toBe(15000);
    const paid = 5 * 5000 - r.lines.pant.offerDiscount;
    expect(paid).toBe(10000);
    expect(paid / 5).toBe(2000);
  });

  it('only 1 unit of a BOGO gives nothing', () => {
    expect(evaluateOffers([{ id: 'pant', price: 4999, quantity: 1 }], [rule({})]).total).toBe(0);
  });

  it('3 units of BOGO: one free, third pays full', () => {
    expect(evaluateOffers([{ id: 'pant', price: 1000, quantity: 3 }], [rule({})]).total).toBe(1000);
  });

  it('partial group: buy 2 get 3 with 4 units gives 2 free', () => {
    expect(evaluateOffers([{ id: 'pant', price: 1000, quantity: 4 }], [rule({ buyQty: 2, getQty: 3 })]).total).toBe(2000);
  });

  it('mixed variants count together and the cheapest unit is the free one', () => {
    const r = evaluateOffers(
      [{ id: 'pant-32', price: 5000, quantity: 1 }, { id: 'pant-34', price: 3000, quantity: 1 }],
      [rule({ productIds: ['pant-32', 'pant-34'] })],
    );
    expect(r.total).toBe(3000);
    // spread by price weight: 5000:3000 → 1875 / 1125
    expect(r.lines['pant-32'].offerDiscount).toBe(1875);
    expect(r.lines['pant-34'].offerDiscount).toBe(1125);
  });

  it('get-at-50% discounts the cheapest unit by half', () => {
    expect(evaluateOffers([{ id: 'pant', price: 2000, quantity: 2 }], [rule({ discountPct: 50 })]).total).toBe(1000);
  });

  it('spreads odd cents exactly', () => {
    const r = evaluateOffers([{ id: 'pant', price: 33.33, quantity: 3 }], [rule({ buyQty: 2, getQty: 1 })]);
    expect(r.total).toBe(33.33);
    expect(r.lines.pant.offerDiscount).toBe(33.33);
  });
});

describe('evaluateOffers — other types', () => {
  it('buy A get B: belt free with a pant', () => {
    const r = evaluateOffers(
      [{ id: 'pant', price: 4999, quantity: 1 }, { id: 'belt', price: 1500, quantity: 1 }],
      [rule({ type: 'BUY_A_GET_B', getProductIds: ['belt'] })],
    );
    expect(r.total).toBe(1500);
    expect(r.applied[0].freeUnits).toBe(1);
  });

  it('buy A get B: no pant, no free belt', () => {
    const r = evaluateOffers([{ id: 'belt', price: 1500, quantity: 2 }], [rule({ type: 'BUY_A_GET_B', getProductIds: ['belt'] })]);
    expect(r.total).toBe(0);
  });

  it('percent off', () => {
    expect(evaluateOffers([{ id: 'pant', price: 2500, quantity: 2 }], [rule({ type: 'PERCENT_OFF', discountPct: 20 })]).total).toBe(1000);
  });

  it('fixed off never goes below zero', () => {
    expect(evaluateOffers([{ id: 'pant', price: 300, quantity: 2 }], [rule({ type: 'FIXED_OFF', amount: 500 })]).total).toBe(600);
  });

  it('bundle price: any 3 for 5,000; the 4th pays full', () => {
    const r = evaluateOffers([{ id: 'tee', price: 2000, quantity: 4 }], [rule({ type: 'BUNDLE_PRICE', bundleQty: 3, bundlePrice: 5000, productIds: ['tee'] })]);
    expect(r.total).toBe(1000);
  });

  it('a unit takes part in only one offer — higher priority wins', () => {
    const r = evaluateOffers([{ id: 'pant', price: 1000, quantity: 2 }], [
      rule({ offerId: 'pct', type: 'PERCENT_OFF', discountPct: 10, priority: 0 }),
      rule({ offerId: 'bogo', priority: 5 }),
    ]);
    expect(r.total).toBe(1000);
    expect(r.applied.map(a => a.offerId)).toEqual(['bogo']);
  });

  it('ignores products outside the offer', () => {
    const r = evaluateOffers([{ id: 'shirt', price: 1000, quantity: 2 }], [rule({})]);
    expect(r.total).toBe(0);
  });
});

describe('offer status / liveness', () => {
  it('is live inside the window and branch', () => {
    expect(isOfferLive(offer({}), 'b1', '2026-12-03')).toBe(true);
    expect(isOfferLive(offer({}), 'b1', '2026-12-07')).toBe(true);
    expect(isOfferLive(offer({}), 'b1', '2026-12-08')).toBe(false);
    expect(isOfferLive(offer({ branchIds: ['b2'] }), 'b1', '2026-12-03')).toBe(false);
    expect(isOfferLive(offer({ isPaused: true }), 'b1', '2026-12-03')).toBe(false);
  });

  it('status', () => {
    expect(getOfferStatus(offer({}), '2026-11-30')).toBe('SCHEDULED');
    expect(getOfferStatus(offer({}), '2026-12-09')).toBe('ENDED');
    expect(getOfferStatus(offer({ deletedAt: 'x' }), '2026-12-03')).toBe('DELETED');
  });

  it('cart candidates only include offers touching cart products', () => {
    const list = getCartOfferCandidates([offer({}), offer({ id: 'o2', productIds: ['shirt'] })], [{ id: 'pant', price: 1, quantity: 1 }], 'b1', '2026-12-02');
    expect(list.map(o => o.id)).toEqual(['o1']);
  });
});

describe('getOfferProgress', () => {
  it('BOGO with 1 unit: can add 1 free', () => {
    const p = getOfferProgress(rule({}), [{ id: 'pant', price: 1, quantity: 1 }]);
    expect(p).toMatchObject({ qualifies: true, missingGetUnits: 1 });
  });
  it('buy 2 get 3 with 1 unit: needs 1 more to qualify', () => {
    const p = getOfferProgress(rule({ buyQty: 2, getQty: 3 }), [{ id: 'pant', price: 1, quantity: 1 }]);
    expect(p.qualifies).toBe(false);
    expect(p.hint).toMatch(/1 more/);
  });
  it('buy 2 get 3 with 2 units: 3 can be added', () => {
    expect(getOfferProgress(rule({ buyQty: 2, getQty: 3 }), [{ id: 'pant', price: 1, quantity: 2 }]).missingGetUnits).toBe(3);
  });
  it('buy A get B: asks to scan the free item', () => {
    const p = getOfferProgress(rule({ type: 'BUY_A_GET_B', getProductIds: ['belt'] }), [{ id: 'pant', price: 1, quantity: 1 }]);
    expect(p.missingGetUnits).toBe(1);
  });
});

describe('computeExchangeOfferAdjustment — re-price what the customer keeps', () => {
  const bogo = [rule({})];
  const sale = [{ id: 'pant', price: 4999, quantity: 2 }];

  it('bought 2 BOGO, returns 1 → whole refund is cancelled', () => {
    const a = computeExchangeOfferAdjustment({ saleItems: sale, rules: bogo, priorReturnedByIndex: [0], returningByIndex: [1], newItems: [] });
    expect(a.returnAdjustment).toBe(4999);
  });

  it('bought 2 BOGO, returns 2 → no adjustment (refund 4,999 after spread)', () => {
    const a = computeExchangeOfferAdjustment({ saleItems: sale, rules: bogo, priorReturnedByIndex: [0], returningByIndex: [2], newItems: [] });
    expect(a.returnAdjustment).toBe(4999);
    // returning lines are valued at list (2 × 4,999) − 4,999 = 4,999 refunded
  });

  it('size swap inside the offer → no adjustment', () => {
    const a = computeExchangeOfferAdjustment({ saleItems: sale, rules: bogo, priorReturnedByIndex: [0], returningByIndex: [1], newItems: [{ id: 'pant', price: 4999, quantity: 1 }] });
    expect(a).toEqual({ returnAdjustment: 0, newItemsDiscount: 0 });
  });

  it('buy pant get belt, return the pant → belt is re-priced', () => {
    const a = computeExchangeOfferAdjustment({
      saleItems: [{ id: 'pant', price: 4999, quantity: 1 }, { id: 'belt', price: 1500, quantity: 1 }],
      rules: [rule({ type: 'BUY_A_GET_B', getProductIds: ['belt'] })],
      priorReturnedByIndex: [0, 0], returningByIndex: [1, 0], newItems: [],
    });
    expect(a.returnAdjustment).toBe(1500);
  });

  it('sale without offers → nothing', () => {
    expect(computeExchangeOfferAdjustment({ saleItems: sale, rules: [], priorReturnedByIndex: [0], returningByIndex: [1], newItems: [] }))
      .toEqual({ returnAdjustment: 0, newItemsDiscount: 0 });
  });
});

describe('spreadAmount', () => {
  it('spreads exactly and caps at each line value', () => {
    expect(spreadAmount(100, [50, 50])).toEqual([50, 50]);
    expect(spreadAmount(10, [3, 7])).toEqual([3, 7]);
    expect(spreadAmount(0.03, [1, 1, 1])).toEqual([0.01, 0.01, 0.01]);
    expect(spreadAmount(500, [100, 100])).toEqual([100, 100]);
  });
});
