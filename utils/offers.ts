// Offer engine — pure functions, no React / Supabase. See docs/map/offers.md.
//
// Money model: an offer turns into a discount on LIST price, spread across every
// unit that took part, weighted by price. So "buy 2 get 3 free" on 5 × 5,000
// pants (cost 1,500) records 10,000 paid, each unit at 2,000 net — reports see
// real per-unit revenue (2,000 vs 1,500 cost) instead of three "free, loss-making"
// units and two inflated ones. Manual item / bill discounts apply AFTER offers.
import type { AppliedOffer, Offer, OfferType } from '../types';
import { fmtCurrency } from './formatters';

export interface OfferLine {
  id: string;        // product id
  price: number;     // list price per unit
  quantity: number;
}

/** The parts of an offer the engine needs — a live Offer or a sale's snapshot. */
export type OfferRule = AppliedOffer['rule'] & { offerId: string; name: string };

export interface OfferEvaluation {
  /** Per product id: offer savings on that whole line, and the offer that gave most of it. */
  lines: Record<string, { offerDiscount: number; offerId: string }>;
  applied: AppliedOffer[];
  total: number;
}

export const OFFER_TYPE_LABELS: Record<OfferType, string> = {
  BUY_X_GET_Y: 'Buy X Get Y',
  BUY_A_GET_B: 'Buy A Get B',
  PERCENT_OFF: 'Percent off',
  FIXED_OFF: 'Amount off each',
  BUNDLE_PRICE: 'Bundle price',
};

const toCents = (n: number): number => Math.round((Number(n) || 0) * 100);
const fromCents = (c: number): number => c / 100;

/** Store-local calendar day, YYYY-MM-DD (matches how sale dates are stored). */
export const localDateString = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const toOfferRule = (offer: Offer): OfferRule => ({
  offerId: offer.id,
  name: offer.name,
  type: offer.type,
  buyQty: offer.buyQty,
  getQty: offer.getQty,
  discountPct: offer.discountPct,
  amount: offer.amount,
  bundleQty: offer.bundleQty,
  bundlePrice: offer.bundlePrice,
  productIds: offer.productIds,
  getProductIds: offer.getProductIds,
  priority: offer.priority,
});

export const rulesFromAppliedOffers = (applied: AppliedOffer[] | undefined): OfferRule[] =>
  (applied ?? []).map(a => ({ ...a.rule, offerId: a.offerId, name: a.name }));

export type OfferStatus = 'ACTIVE' | 'SCHEDULED' | 'ENDED' | 'PAUSED' | 'DELETED';

export const getOfferStatus = (offer: Offer, today: string = localDateString()): OfferStatus => {
  if (offer.deletedAt) return 'DELETED';
  if (offer.endDate < today) return 'ENDED';
  if (offer.isPaused) return 'PAUSED';
  if (offer.startDate > today) return 'SCHEDULED';
  return 'ACTIVE';
};

export const isOfferLive = (offer: Offer, branchId: string, today: string = localDateString()): boolean =>
  getOfferStatus(offer, today) === 'ACTIVE' &&
  (!offer.branchIds || offer.branchIds.length === 0 || offer.branchIds.includes(branchId));

/** Every product id an offer touches (buy side + get side). */
export const offerProductIds = (rule: Pick<OfferRule, 'productIds' | 'getProductIds'>): Set<string> =>
  new Set([...(rule.productIds ?? []), ...(rule.getProductIds ?? [])]);

/** Live offers that involve at least one product in the cart, highest priority first. */
export const getCartOfferCandidates = (offers: Offer[], lines: OfferLine[], branchId: string, today: string = localDateString()): Offer[] => {
  const inCart = new Set(lines.filter(l => l.quantity > 0).map(l => l.id));
  return offers
    .filter(o => isOfferLive(o, branchId, today))
    .filter(o => [...offerProductIds(o)].some(id => inCart.has(id)))
    .sort((a, b) => b.priority - a.priority);
};

/** Short human summary, e.g. "Buy 2 Get 3 Free", "20% off", "Any 3 for LKR 5,000.00". */
export const describeOffer = (rule: Pick<OfferRule, 'type' | 'buyQty' | 'getQty' | 'discountPct' | 'amount' | 'bundleQty' | 'bundlePrice'>): string => {
  const getText = (qty: number) => rule.discountPct >= 100 ? `Get ${qty} Free` : `Get ${qty} at ${rule.discountPct}% off`;
  switch (rule.type) {
    case 'BUY_X_GET_Y': return `Buy ${rule.buyQty} ${getText(rule.getQty)}`;
    case 'BUY_A_GET_B': return `Buy ${rule.buyQty} ${getText(rule.getQty)} (selected items)`;
    case 'PERCENT_OFF': return `${rule.discountPct}% off`;
    case 'FIXED_OFF': return `${fmtCurrency(rule.amount)} off each`;
    case 'BUNDLE_PRICE': return `Any ${rule.bundleQty} for ${fmtCurrency(rule.bundlePrice)}`;
  }
};

interface Unit { lineId: string; priceCents: number; used: boolean; discountCents: number; offerCents: Record<string, number>; }

const byPriceDesc = (a: Unit, b: Unit) => b.priceCents - a.priceCents;
const byPriceAsc = (a: Unit, b: Unit) => a.priceCents - b.priceCents;

/** Spread `totalCents` over `units` by price weight, exact to the cent (largest-remainder). */
const allocate = (totalCents: number, units: Unit[], offerId: string): void => {
  if (totalCents <= 0 || units.length === 0) return;
  const weightSum = units.reduce((s, u) => s + u.priceCents, 0);
  const raw = units.map(u => weightSum > 0 ? (totalCents * u.priceCents) / weightSum : totalCents / units.length);
  const shares = raw.map(Math.floor);
  let leftover = totalCents - shares.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; leftover > 0 && k < order.length; k++, leftover--) shares[order[k].i] += 1;
  units.forEach((u, i) => {
    const share = Math.min(shares[i], u.priceCents - u.discountCents);
    u.discountCents += share;
    u.offerCents[offerId] = (u.offerCents[offerId] ?? 0) + share;
  });
};

const pctOf = (cents: number, pct: number): number => Math.round((cents * Math.min(100, Math.max(0, pct))) / 100);

/**
 * Apply `rules` (the offers the cashier pressed "Apply" on — or a sale's snapshot)
 * to `lines`. Each unit takes part in at most one offer; higher priority first.
 */
export const evaluateOffers = (lines: OfferLine[], rules: OfferRule[]): OfferEvaluation => {
  const units: Unit[] = [];
  for (const line of lines) {
    for (let i = 0; i < Math.max(0, Math.floor(line.quantity)); i++) {
      units.push({ lineId: line.id, priceCents: toCents(line.price), used: false, discountCents: 0, offerCents: {} });
    }
  }

  const applied: AppliedOffer[] = [];
  const ordered = [...rules].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  for (const rule of ordered) {
    const buySet = new Set(rule.productIds ?? []);
    const free = (u: Unit) => !u.used;
    let participants: Unit[] = [];
    let freeUnits = 0;
    let discountCents = 0;

    if (rule.type === 'BUY_X_GET_Y') {
      const buy = Math.max(1, rule.buyQty), get = Math.max(1, rule.getQty);
      const elig = units.filter(u => free(u) && buySet.has(u.lineId)).sort(byPriceDesc);
      const group = buy + get;
      const full = Math.floor(elig.length / group);
      const rem = elig.length % group;
      freeUnits = full * get + Math.max(0, rem - buy);
      if (freeUnits === 0) continue;
      // Cheapest units are the free ones; the most expensive ones are "bought".
      const gets = [...elig].sort(byPriceAsc).slice(0, freeUnits);
      const getSet = new Set(gets);
      const buyers = elig.filter(u => !getSet.has(u)).slice(0, full * buy + (rem > buy ? buy : 0));
      participants = [...buyers, ...gets];
      discountCents = gets.reduce((s, u) => s + pctOf(u.priceCents, rule.discountPct), 0);
    } else if (rule.type === 'BUY_A_GET_B') {
      const buy = Math.max(1, rule.buyQty), get = Math.max(1, rule.getQty);
      const getSetIds = new Set((rule.getProductIds ?? []).filter(id => !buySet.has(id)));
      const buyUnits = units.filter(u => free(u) && buySet.has(u.lineId)).sort(byPriceDesc);
      const getUnits = units.filter(u => free(u) && getSetIds.has(u.lineId)).sort(byPriceAsc);
      const gets = getUnits.slice(0, Math.floor(buyUnits.length / buy) * get);
      freeUnits = gets.length;
      if (freeUnits === 0) continue;
      const buyers = buyUnits.slice(0, Math.ceil(freeUnits / get) * buy);
      participants = [...buyers, ...gets];
      discountCents = gets.reduce((s, u) => s + pctOf(u.priceCents, rule.discountPct), 0);
    } else if (rule.type === 'PERCENT_OFF' || rule.type === 'FIXED_OFF') {
      participants = units.filter(u => free(u) && buySet.has(u.lineId));
      if (participants.length === 0) continue;
      for (const u of participants) {
        const off = rule.type === 'PERCENT_OFF'
          ? pctOf(u.priceCents, rule.discountPct)
          : Math.min(u.priceCents, toCents(rule.amount));
        u.discountCents += off;
        u.offerCents[rule.offerId] = (u.offerCents[rule.offerId] ?? 0) + off;
        discountCents += off;
      }
      participants.forEach(u => { u.used = true; });
      applied.push({ offerId: rule.offerId, name: rule.name, discount: fromCents(discountCents), units: participants.length, freeUnits: 0, rule: stripRule(rule) });
      continue;
    } else if (rule.type === 'BUNDLE_PRICE') {
      const size = Math.max(2, rule.bundleQty);
      const elig = units.filter(u => free(u) && buySet.has(u.lineId)).sort(byPriceDesc);
      const bundleCents = toCents(rule.bundlePrice);
      for (let g = 0; g + size <= elig.length; g += size) {
        const grp = elig.slice(g, g + size);
        const grpDiscount = Math.max(0, grp.reduce((s, u) => s + u.priceCents, 0) - bundleCents);
        if (grpDiscount === 0) continue;
        allocate(grpDiscount, grp, rule.offerId);
        grp.forEach(u => { u.used = true; });
        participants.push(...grp);
        discountCents += grpDiscount;
      }
      if (participants.length === 0) continue;
      applied.push({ offerId: rule.offerId, name: rule.name, discount: fromCents(discountCents), units: participants.length, freeUnits: 0, rule: stripRule(rule) });
      continue;
    }

    if (discountCents <= 0) continue;
    allocate(discountCents, participants, rule.offerId);
    participants.forEach(u => { u.used = true; });
    applied.push({ offerId: rule.offerId, name: rule.name, discount: fromCents(discountCents), units: participants.length, freeUnits, rule: stripRule(rule) });
  }

  const perLine: Record<string, { cents: number; byOffer: Record<string, number> }> = {};
  for (const u of units) {
    if (u.discountCents <= 0) continue;
    const entry = perLine[u.lineId] ?? (perLine[u.lineId] = { cents: 0, byOffer: {} });
    entry.cents += u.discountCents;
    for (const [id, c] of Object.entries(u.offerCents)) entry.byOffer[id] = (entry.byOffer[id] ?? 0) + c;
  }
  const result: OfferEvaluation['lines'] = {};
  let totalCents = 0;
  for (const [lineId, entry] of Object.entries(perLine)) {
    const offerId = Object.entries(entry.byOffer).sort((a, b) => b[1] - a[1])[0][0];
    result[lineId] = { offerDiscount: fromCents(entry.cents), offerId };
    totalCents += entry.cents;
  }
  return { lines: result, applied, total: fromCents(totalCents) };
};

const stripRule = (rule: OfferRule): AppliedOffer['rule'] => ({
  type: rule.type,
  buyQty: rule.buyQty,
  getQty: rule.getQty,
  discountPct: rule.discountPct,
  amount: rule.amount,
  bundleQty: rule.bundleQty,
  bundlePrice: rule.bundlePrice,
  productIds: [...(rule.productIds ?? [])],
  getProductIds: [...(rule.getProductIds ?? [])],
  priority: rule.priority ?? 0,
});

export interface OfferProgress {
  /** True when applying the offer right now would give a discount. */
  qualifies: boolean;
  /** Units of the scanned item(s) the POS can add for free/discounted right now. */
  missingGetUnits: number;
  /** Cashier-facing nudge, e.g. "Add 1 more to qualify". Empty when nothing to say. */
  hint: string;
}

/** Where the cart stands against one offer — drives the checkout panel's offer card. */
export const getOfferProgress = (offer: Pick<OfferRule, 'type' | 'buyQty' | 'getQty' | 'bundleQty' | 'productIds' | 'getProductIds'>, lines: OfferLine[]): OfferProgress => {
  const qtyIn = (ids: Set<string>) => lines.reduce((s, l) => s + (ids.has(l.id) ? Math.max(0, l.quantity) : 0), 0);
  const buySet = new Set(offer.productIds ?? []);
  const n = qtyIn(buySet);

  if (offer.type === 'BUY_X_GET_Y') {
    const buy = Math.max(1, offer.buyQty), get = Math.max(1, offer.getQty);
    const group = buy + get;
    const rem = n % group;
    const freeNow = Math.floor(n / group) * get + Math.max(0, rem - buy);
    if (n < buy) return { qualifies: false, missingGetUnits: 0, hint: `Add ${buy - n} more to qualify` };
    const missing = rem >= buy ? group - rem : 0;
    return {
      qualifies: freeNow > 0 || missing > 0,
      missingGetUnits: missing,
      hint: missing > 0 ? `Add ${missing} more under this offer` : '',
    };
  }
  if (offer.type === 'BUY_A_GET_B') {
    const buy = Math.max(1, offer.buyQty), get = Math.max(1, offer.getQty);
    const getIds = new Set((offer.getProductIds ?? []).filter(id => !buySet.has(id)));
    const allowed = Math.floor(n / buy) * get;
    const have = qtyIn(getIds);
    if (n < buy) return { qualifies: false, missingGetUnits: 0, hint: `Add ${buy - n} more qualifying item${buy - n > 1 ? 's' : ''}` };
    const missing = Math.max(0, allowed - have);
    return {
      qualifies: allowed > 0,
      missingGetUnits: missing,
      hint: missing > 0 ? `Scan ${missing} offer item${missing > 1 ? 's' : ''} to give free` : '',
    };
  }
  if (offer.type === 'BUNDLE_PRICE') {
    const size = Math.max(2, offer.bundleQty);
    const rem = n % size;
    return {
      qualifies: n >= size,
      missingGetUnits: 0,
      hint: rem > 0 ? `Add ${size - rem} more for the bundle price` : '',
    };
  }
  return { qualifies: n > 0, missingGetUnits: 0, hint: '' };
};

export interface ExchangeOfferAdjustment {
  /** Amount to take OFF the refund for returned units (their bundle no longer applies). */
  returnAdjustment: number;
  /** Extra discount earned by new same-offer items that re-form a bundle. */
  newItemsDiscount: number;
}

/**
 * Returns policy: re-price what the customer keeps (docs/plans/offers-feature.md §6.7).
 *   delta = offerDiscount(kept before) − offerDiscount(kept after)
 * New items that belong to one of the sale's offers count as "kept after" (a size
 * swap stays inside the bundle). delta > 0 reduces the refund; delta < 0 becomes a
 * discount on those new items. Uses the sale's snapshot, so it works after the offer ended.
 */
export const computeExchangeOfferAdjustment = (args: {
  saleItems: OfferLine[];            // index-aligned with the sale's items
  rules: OfferRule[];                // the sale's applied offers
  priorReturnedByIndex: number[];
  returningByIndex: number[];
  newItems: OfferLine[];
}): ExchangeOfferAdjustment => {
  if (args.rules.length === 0) return { returnAdjustment: 0, newItemsDiscount: 0 };
  const touched = new Set<string>();
  args.rules.forEach(r => offerProductIds(r).forEach(id => touched.add(id)));

  const before = args.saleItems.map((l, i) => ({ ...l, quantity: Math.max(0, l.quantity - (args.priorReturnedByIndex[i] ?? 0)) }));
  const after = before.map((l, i) => ({ ...l, quantity: Math.max(0, l.quantity - (args.returningByIndex[i] ?? 0)) }));
  const swaps = args.newItems.filter(l => touched.has(l.id));
  const delta = toCents(evaluateOffers(before, args.rules).total) - toCents(evaluateOffers([...after, ...swaps], args.rules).total);
  return delta >= 0
    ? { returnAdjustment: fromCents(delta), newItemsDiscount: 0 }
    : { returnAdjustment: 0, newItemsDiscount: fromCents(-delta) };
};

/**
 * Spread `amount` over lines by their current value, never taking a line below 0.
 * Returns per-line amounts (same order), exact to the cent.
 */
export const spreadAmount = (amount: number, lineValues: number[]): number[] => {
  const cents = toCents(amount);
  const caps = lineValues.map(v => Math.max(0, toCents(v)));
  const capSum = caps.reduce((s, v) => s + v, 0);
  const target = Math.min(cents, capSum);
  if (target <= 0 || capSum === 0) return lineValues.map(() => 0);
  const raw = caps.map(c => (target * c) / capSum);
  const shares = raw.map(Math.floor);
  let leftover = target - shares.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; leftover > 0 && k < order.length; k++, leftover--) shares[order[k].i] += 1;
  return shares.map((s, i) => fromCents(Math.min(s, caps[i])));
};
