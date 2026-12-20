import 'server-only';
import { db } from './supabase-server';
import type { Addition, CouponRule, ShippingRate } from './checkout-core';
import type { Offer } from './offers-core';
import { isOfferLive, toOfferRule, type OfferRule } from './offers-core';

/** Live (uncached) reads the checkout needs. Small tables; only ever called from server actions. */

const num = (v: unknown) => Number(v ?? 0);

export async function loadLiveOffers(branchId: string): Promise<{ offers: Offer[]; rules: OfferRule[] }> {
  const { data: all } = await db().from('offers').select('*').is('deleted_at', null);
  // An offer can run in the shop, on the web, or both (offers.channels, migration 025).
  const data = (all ?? []).filter(r => ((r.channels as string[] | null) ?? ['POS', 'WEB']).includes('WEB'));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  const offers: Offer[] = data.map(r => ({
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    type: r.type,
    buyQty: num(r.buy_qty ?? 1),
    getQty: num(r.get_qty ?? 1),
    discountPct: num(r.discount_pct ?? 100),
    amount: num(r.amount),
    bundleQty: num(r.bundle_qty ?? 2),
    bundlePrice: num(r.bundle_price),
    productIds: r.product_ids ?? [],
    getProductIds: r.get_product_ids ?? [],
    branchIds: r.branch_ids && r.branch_ids.length > 0 ? r.branch_ids : null,
    startDate: String(r.start_date).slice(0, 10),
    endDate: String(r.end_date).slice(0, 10),
    isPaused: !!r.is_paused,
    priority: num(r.priority),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at ?? null,
  }));
  const live = offers.filter(o => isOfferLive(o, branchId, today));
  return { offers: live, rules: live.map(toOfferRule) };
}

export async function loadShippingRates(): Promise<ShippingRate[]> {
  const { data } = await db().from('web_shipping_rates').select('district, fee, free_over').eq('is_active', true).order('sort');
  return (data ?? []).map(r => ({ district: r.district, fee: num(r.fee), freeOver: r.free_over === null ? null : num(r.free_over) }));
}

export async function loadAdditions(): Promise<Addition[]> {
  const { data } = await db()
    .from('web_checkout_additions')
    .select('id, name, type, value, payment_methods')
    .eq('is_active', true)
    .order('sort');
  return (data ?? []).map(r => ({
    id: r.id,
    name: r.name,
    type: r.type,
    value: num(r.value),
    paymentMethods: r.payment_methods,
  }));
}

/** A coupon the shopper typed. Returns null for unknown / inactive / out of date / used up. */
export async function findCoupon(code: string, customerPhone?: string): Promise<CouponRule | null> {
  const c = code.trim().toUpperCase();
  if (!c || c.length > 40) return null;
  const { data } = await db().from('web_coupons').select('*').eq('code', c).eq('is_active', true).maybeSingle();
  if (!data) return null;
  const now = Date.now();
  if (data.starts_at && new Date(data.starts_at).getTime() > now) return null;
  if (data.ends_at && new Date(data.ends_at).getTime() < now) return null;
  if (data.max_uses !== null && data.uses >= data.max_uses) return null;
  if ((data.first_order_only || data.per_customer_limit) && customerPhone) {
    const { count } = await db()
      .from('web_orders')
      .select('id', { count: 'exact', head: true })
      .eq('phone', customerPhone)
      .not('status', 'in', '(CANCELLED,FAILED_DELIVERY)');
    if (data.first_order_only && (count ?? 0) > 0) return null;
  }
  return {
    id: data.id,
    code: data.code,
    type: data.type,
    value: num(data.value),
    minSpend: num(data.min_spend),
    allowWithOffers: !!data.allow_with_offers,
  };
}

/** The automatic discount (no code) with the best value, if any is running. */
export async function findAutomaticCoupon(): Promise<CouponRule | null> {
  const { data } = await db().from('web_coupons').select('*').eq('is_active', true).eq('is_automatic', true);
  const now = Date.now();
  const live = (data ?? []).filter(
    d =>
      (!d.starts_at || new Date(d.starts_at).getTime() <= now) &&
      (!d.ends_at || new Date(d.ends_at).getTime() >= now) &&
      (d.max_uses === null || d.uses < d.max_uses),
  );
  const best = live.sort((a, b) => num(b.value) - num(a.value))[0];
  return best
    ? { id: best.id, code: best.code, type: best.type, value: num(best.value), minSpend: num(best.min_spend), allowWithOffers: !!best.allow_with_offers }
    : null;
}

export async function findGiftCard(code: string): Promise<{ id: string; balance: number; expiresAt: string | null } | null> {
  const c = code.trim().toUpperCase().replace(/\s+/g, '');
  if (!c || c.length > 40) return null;
  const { data } = await db().from('gift_cards').select('id, balance, status, expires_at').eq('code', c).maybeSingle();
  if (!data || data.status !== 'ACTIVE') return null;
  if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) return null;
  return { id: data.id, balance: num(data.balance), expiresAt: data.expires_at };
}
