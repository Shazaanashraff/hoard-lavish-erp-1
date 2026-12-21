// Website store (migration 025, docs/ecommerce/03-ARCHITECTURE.md). Read and publish only;
// orders are created by the website server, stock moves only through the fn_web_* RPCs.
import { supabase } from '../supabaseClient';
import type {
  WebOrderSummary, WebVariantLink, WebOrderStatus, WebOrderDetail, WebSettings, WebShippingRate, WebCoupon, WebAddition, WebPage,
} from '../../types';
import type { SupabaseErrorLike } from './shared';
import { heroToData, normalizeHero, validateHero, type HomeHero } from '../../web/lib/hero-core';
import { DEFAULT_OFFER_BANNER, normalizeOfferBanner, offerBannerPlacement, offerBannerToData, validateOfferBanner, type OfferBannerData } from '../../web/lib/offer-banner-core';
import { parseUrgencyLeft } from '../../web/lib/catalog-core';

/** True when the error means the web_* tables / RPCs don't exist on this database yet. */
export function isWebStoreMissing(err: unknown): boolean {
  const e = (err ?? {}) as SupabaseErrorLike;
  return e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42883';
}

export async function fetchWebVariantLinks(): Promise<WebVariantLink[]> {
  const { data, error } = await supabase
    .from('web_product_variants')
    .select('product_id, group_id, is_published');
  if (error) throw error;
  return (data ?? []).map(r => ({ productId: r.product_id, groupId: r.group_id, isPublished: r.is_published }));
}

/** The "On website" tick. Finds or creates the product's web group by name (fn_web_group_key). */
export async function setProductOnWebsite(productId: string, published: boolean): Promise<string> {
  const { data, error } = await supabase.rpc('fn_web_set_product_published', {
    p_product_id: productId,
    p_published: published,
  });
  if (error) throw error;
  return data as string;
}

export async function fetchWebOrders(limit = 100): Promise<WebOrderSummary[]> {
  const { data, error } = await supabase
    .from('web_orders')
    .select('id, order_number, status, fulfilment, customer_name, phone, total_amount, payment_method, payment_status, source, campaign, placed_at')
    .order('placed_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map(r => ({
    id: r.id,
    orderNumber: r.order_number,
    status: r.status,
    fulfilment: r.fulfilment,
    customerName: r.customer_name,
    phone: r.phone,
    totalAmount: Number(r.total_amount),
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    source: r.source,
    campaign: r.campaign,
    placedAt: r.placed_at,
  }));
}

// ---------------------------------------------------------------------------------------------
// Orders: detail + lifecycle (the database enforces the state machine in fn_web_set_order_status)
// ---------------------------------------------------------------------------------------------
export async function fetchWebOrderDetail(orderId: string): Promise<WebOrderDetail> {
  const [o, items, events] = await Promise.all([
    supabase.from('web_orders').select('*').eq('id', orderId).single(),
    supabase.from('web_order_items').select('product_name, size, color, quantity, unit_price').eq('order_id', orderId),
    supabase.from('web_order_events').select('id, type, from_status, to_status, actor, note, created_at').eq('order_id', orderId).order('created_at'),
  ]);
  if (o.error) throw o.error;
  if (items.error) throw items.error;
  if (events.error) throw events.error;
  const r = o.data;
  return {
    id: r.id, orderNumber: r.order_number, status: r.status, fulfilment: r.fulfilment,
    customerName: r.customer_name, phone: r.phone, totalAmount: Number(r.total_amount),
    paymentMethod: r.payment_method, paymentStatus: r.payment_status, source: r.source,
    campaign: r.campaign, placedAt: r.placed_at,
    email: r.email ?? '',
    shippingAddress: (r.shipping_address ?? {}) as Record<string, string>,
    itemsSubtotal: Number(r.items_subtotal), offerDiscount: Number(r.offer_discount),
    couponCode: r.coupon_code, couponDiscount: Number(r.coupon_discount),
    giftCardAmount: Number(r.gift_card_amount), shippingFee: Number(r.shipping_fee),
    additionsTotal: Number(r.additions_total), courier: r.courier, trackingNumber: r.tracking_number,
    customerNote: r.customer_note ?? '', staffNote: r.staff_note ?? '',
    reservedUntil: r.reserved_until, saleId: r.sale_id,
    items: (items.data ?? []).map(i => ({
      productName: i.product_name, size: i.size, color: i.color, quantity: i.quantity, unitPrice: Number(i.unit_price),
    })),
    events: (events.data ?? []).map(e => ({
      id: e.id, type: e.type, fromStatus: e.from_status, toStatus: e.to_status,
      actor: e.actor, note: e.note, createdAt: e.created_at,
    })),
  };
}

export async function setWebOrderStatus(
  orderId: string, status: WebOrderStatus, actor: string, note = '', courier?: string, tracking?: string,
): Promise<{ status: string; saleId: string | null }> {
  const { data, error } = await supabase.rpc('fn_web_set_order_status', {
    p_order_id: orderId, p_status: status, p_actor: actor, p_note: note,
    p_courier: courier ?? null, p_tracking: tracking ?? null,
  });
  if (error) throw error;
  const d = (data ?? {}) as { status?: string; sale_id?: string | null };
  return { status: d.status ?? status, saleId: d.sale_id ?? null };
}

export async function markWebOrderPaid(orderId: string, ref: string, actor: string): Promise<void> {
  const { error } = await supabase.rpc('fn_web_mark_paid', { p_order_id: orderId, p_ref: ref || null, p_actor: actor });
  if (error) throw error;
}

/** Plain-English text for the errors the order RPCs raise on purpose. */
export function webOrderErrorMessage(err: unknown): string | null {
  const msg = String((err as { message?: string })?.message ?? '');
  const bad = /^BAD_TRANSITION:([A-Z_]+):([A-Z_]+)/.exec(msg);
  if (bad) return `This order is ${bad[1].toLowerCase().replace('_', ' ')} and cannot move to ${bad[2].toLowerCase().replace('_', ' ')}.`;
  if (msg.startsWith('NOT_PAID:')) return 'Payment has not been received for this order yet. Mark it paid first.';
  if (msg.includes('can only view the shop')) return 'This login is view-only and cannot change orders.';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Reserved-for-web stock: stock held by orders that have not been completed yet
// ---------------------------------------------------------------------------------------------
export interface WebReservedRow { productId: string; branchId: string; reserved: number }

export async function fetchWebReservedStock(): Promise<WebReservedRow[]> {
  const { data, error } = await supabase.from('v_web_reserved_stock').select('product_id, branch_id, reserved');
  if (error) throw error;
  return (data ?? []).map(r => ({ productId: r.product_id, branchId: r.branch_id, reserved: Number(r.reserved) }));
}

// ---------------------------------------------------------------------------------------------
// Settings, shipping, coupons, additions, policy pages
// ---------------------------------------------------------------------------------------------
export async function fetchWebSettings(): Promise<WebSettings> {
  const { data, error } = await supabase.from('web_settings').select('*').eq('id', 1).single();
  if (error) throw error;
  return {
    fulfilmentBranchId: data.fulfilment_branch_id, pickupEnabled: data.pickup_enabled,
    pickupBranchId: data.pickup_branch_id, lowStockThreshold: data.low_stock_threshold,
    reservationMinutes: data.reservation_minutes, whatsappNumber: data.whatsapp_number,
    supportEmail: data.support_email, supportPhone: data.support_phone, siteUrl: data.site_url,
    revalidateSecret: data.revalidate_secret, bankInstructions: data.bank_instructions,
  };
}

export async function saveWebSettings(s: WebSettings): Promise<void> {
  const { error } = await supabase.from('web_settings').update({
    fulfilment_branch_id: s.fulfilmentBranchId, pickup_enabled: s.pickupEnabled,
    pickup_branch_id: s.pickupBranchId, low_stock_threshold: s.lowStockThreshold,
    reservation_minutes: s.reservationMinutes, whatsapp_number: s.whatsappNumber.trim(),
    support_email: s.supportEmail.trim(), support_phone: s.supportPhone.trim(),
    site_url: s.siteUrl.trim().replace(/\/+$/, ''), revalidate_secret: s.revalidateSecret.trim(),
    bank_instructions: s.bankInstructions, updated_at: new Date().toISOString(),
  }).eq('id', 1);
  if (error) throw error;
}

export async function fetchWebShippingRates(): Promise<WebShippingRate[]> {
  const { data, error } = await supabase.from('web_shipping_rates').select('*').order('sort').order('name');
  if (error) throw error;
  return (data ?? []).map(r => ({
    id: r.id, name: r.name, district: r.district, fee: Number(r.fee),
    freeOver: r.free_over == null ? null : Number(r.free_over), isActive: r.is_active,
  }));
}

export async function saveWebShippingRate(r: Omit<WebShippingRate, 'id'> & { id?: string }): Promise<void> {
  const row = { name: r.name.trim(), district: r.district || null, fee: r.fee, free_over: r.freeOver, is_active: r.isActive };
  const { error } = r.id
    ? await supabase.from('web_shipping_rates').update(row).eq('id', r.id)
    : await supabase.from('web_shipping_rates').insert(row);
  if (error) throw error;
}

export async function deleteWebShippingRate(id: string): Promise<void> {
  const { error } = await supabase.from('web_shipping_rates').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchWebCoupons(): Promise<WebCoupon[]> {
  const { data, error } = await supabase.from('web_coupons').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(r => ({
    id: r.id, code: r.code, name: r.name, type: r.type, value: Number(r.value), minSpend: Number(r.min_spend),
    maxUses: r.max_uses, uses: r.uses, firstOrderOnly: r.first_order_only, isAutomatic: r.is_automatic,
    allowWithOffers: r.allow_with_offers, startsAt: r.starts_at, endsAt: r.ends_at, isActive: r.is_active,
  }));
}

export async function saveWebCoupon(c: Omit<WebCoupon, 'id' | 'uses'> & { id?: string }): Promise<void> {
  const row = {
    code: c.isAutomatic ? null : (c.code ?? '').trim().toUpperCase() || null, name: c.name.trim(), type: c.type,
    value: c.value, min_spend: c.minSpend, max_uses: c.maxUses, first_order_only: c.firstOrderOnly,
    is_automatic: c.isAutomatic, allow_with_offers: c.allowWithOffers, starts_at: c.startsAt, ends_at: c.endsAt,
    is_active: c.isActive, updated_at: new Date().toISOString(),
  };
  const { error } = c.id
    ? await supabase.from('web_coupons').update(row).eq('id', c.id)
    : await supabase.from('web_coupons').insert(row);
  if (error) throw error;
}

export async function deleteWebCoupon(id: string): Promise<void> {
  const { error } = await supabase.from('web_coupons').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchWebAdditions(): Promise<WebAddition[]> {
  const { data, error } = await supabase.from('web_checkout_additions').select('*').order('sort').order('name');
  if (error) throw error;
  return (data ?? []).map(r => ({
    id: r.id, name: r.name, type: r.type, value: Number(r.value), paymentMethods: r.payment_methods, isActive: r.is_active,
  }));
}

export async function saveWebAddition(a: Omit<WebAddition, 'id'> & { id?: string }): Promise<void> {
  const row = { name: a.name.trim(), type: a.type, value: a.value, payment_methods: a.paymentMethods, is_active: a.isActive };
  const { error } = a.id
    ? await supabase.from('web_checkout_additions').update(row).eq('id', a.id)
    : await supabase.from('web_checkout_additions').insert(row);
  if (error) throw error;
}

export async function deleteWebAddition(id: string): Promise<void> {
  const { error } = await supabase.from('web_checkout_additions').delete().eq('id', id);
  if (error) throw error;
}

export const WEB_PAGE_SLUGS: { slug: string; title: string }[] = [
  { slug: 'shipping', title: 'Shipping' }, { slug: 'returns', title: 'Returns & exchanges' },
  { slug: 'privacy', title: 'Privacy' }, { slug: 'terms', title: 'Terms' },
  { slug: 'about', title: 'About us' }, { slug: 'contact', title: 'Contact' },
];

export async function fetchWebPages(): Promise<WebPage[]> {
  const { data, error } = await supabase.from('web_content_blocks').select('placement, data').like('placement', 'page:%');
  if (error) throw error;
  const bySlug = new Map((data ?? []).map(r => [String(r.placement).slice(5), (r.data ?? {}) as { title?: string; body?: string }]));
  return WEB_PAGE_SLUGS.map(p => ({ slug: p.slug, title: bySlug.get(p.slug)?.title || p.title, body: bySlug.get(p.slug)?.body || '' }));
}

export async function saveWebPage(p: WebPage): Promise<void> {
  const placement = `page:${p.slug}`;
  const { data: existing, error: e1 } = await supabase.from('web_content_blocks').select('id').eq('placement', placement).limit(1).maybeSingle();
  if (e1) throw e1;
  const row = { placement, data: { title: p.title.trim(), body: p.body }, is_active: true, updated_at: new Date().toISOString() };
  const { error } = existing
    ? await supabase.from('web_content_blocks').update(row).eq('id', existing.id)
    : await supabase.from('web_content_blocks').insert(row);
  if (error) throw error;
}

// ---------------------------------------------------------------------------------------------
// Home banner (hero): web_content_blocks, placement 'home_hero'. Rules live in web/lib/hero-core.ts.
// ---------------------------------------------------------------------------------------------
export async function fetchWebHero(): Promise<HomeHero> {
  const { data, error } = await supabase.from('web_content_blocks').select('data').eq('placement', 'home_hero')
    .order('sort').limit(1).maybeSingle();
  if (error) throw error;
  return normalizeHero(data?.data);
}

export async function saveWebHero(h: HomeHero): Promise<void> {
  const problem = validateHero(h);
  if (problem) throw new Error(problem);
  const { data: existing, error: e1 } = await supabase.from('web_content_blocks').select('id').eq('placement', 'home_hero')
    .order('sort').limit(1).maybeSingle();
  if (e1) throw e1;
  const row = { placement: 'home_hero', data: heroToData(h), is_active: true, starts_at: null, ends_at: null, updated_at: new Date().toISOString() };
  const { error } = existing
    ? await supabase.from('web_content_blocks').update(row).eq('id', existing.id)
    : await supabase.from('web_content_blocks').insert(row);
  if (error) throw error;
}

// ---------------------------------------------------------------------------------------------
// Offer banner (what the website shows for an offer besides its name, note and products):
// web_content_blocks, placement 'offer:<offerId>'. Rules live in web/lib/offer-banner-core.ts.
// ---------------------------------------------------------------------------------------------
export async function fetchWebOfferBanner(offerId: string): Promise<OfferBannerData> {
  const { data, error } = await supabase.from('web_content_blocks').select('data').eq('placement', offerBannerPlacement(offerId))
    .order('sort').limit(1).maybeSingle();
  if (error) throw error;
  return data ? normalizeOfferBanner(data.data) : { ...DEFAULT_OFFER_BANNER };
}

export async function saveWebOfferBanner(offerId: string, b: OfferBannerData): Promise<void> {
  const problem = validateOfferBanner(b);
  if (problem) throw new Error(problem);
  const placement = offerBannerPlacement(offerId);
  const { data: existing, error: e1 } = await supabase.from('web_content_blocks').select('id').eq('placement', placement)
    .order('sort').limit(1).maybeSingle();
  if (e1) throw e1;
  const row = { placement, data: offerBannerToData(b), is_active: true, starts_at: null, ends_at: null, updated_at: new Date().toISOString() };
  const { error } = existing
    ? await supabase.from('web_content_blocks').update(row).eq('id', existing.id)
    : await supabase.from('web_content_blocks').insert(row);
  if (error) throw error;
}

// ---------------------------------------------------------------------------------------------
// "Only N left": a number the admin shows under a website product (web_product_groups.details.urgencyLeft)
// ---------------------------------------------------------------------------------------------
/** groupId → the number set for it. Only groups that have one are returned. */
export async function fetchWebUrgency(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('web_product_groups').select('id, urgency:details->>urgencyLeft')
    .not('details->>urgencyLeft', 'is', null);
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as unknown as { id: string; urgency: string | null }[]) {
    const n = parseUrgencyLeft(r.urgency);
    if (n !== null) out[r.id] = n;
  }
  return out;
}

/** Set (1–99) or clear (null) the number. Keeps every other key in the group's details. */
export async function setWebUrgencyLeft(groupId: string, value: number | null): Promise<void> {
  if (value !== null && parseUrgencyLeft(value) === null) throw new Error('Enter a whole number from 1 to 99, or leave it empty.');
  const { data, error: e1 } = await supabase.from('web_product_groups').select('details').eq('id', groupId).single();
  if (e1) throw e1;
  const details = { ...((data?.details ?? {}) as Record<string, unknown>) };
  if (value === null) delete details.urgencyLeft;
  else details.urgencyLeft = value;
  const { error } = await supabase.from('web_product_groups').update({ details, updated_at: new Date().toISOString() }).eq('id', groupId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------------------------
// Tell the store its cached catalogue changed (best effort: the store also refreshes on its own)
// ---------------------------------------------------------------------------------------------
let cachedStoreLink: { siteUrl: string; secret: string; at: number } | null = null;

/** Where the store lives and the shared secret (web_settings). Cached for five minutes. */
export async function getStoreLink(): Promise<{ siteUrl: string; secret: string }> {
  if (!cachedStoreLink || Date.now() - cachedStoreLink.at > 5 * 60_000) {
    const { data } = await supabase.from('web_settings').select('site_url, revalidate_secret').eq('id', 1).maybeSingle();
    cachedStoreLink = { siteUrl: data?.site_url ?? '', secret: data?.revalidate_secret ?? '', at: Date.now() };
  }
  return { siteUrl: cachedStoreLink.siteUrl, secret: cachedStoreLink.secret };
}

export async function refreshStoreCache(tags: string[] = ['catalog']): Promise<boolean> {
  try {
    const { siteUrl, secret } = await getStoreLink();
    if (!siteUrl || !secret) return false;
    const res = await fetch(`${siteUrl}/api/revalidate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret, tags }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function forgetStoreLink(): void {
  cachedStoreLink = null;
}
