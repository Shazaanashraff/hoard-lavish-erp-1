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
import {
  categoryProblem, detailsWithRows, displayDetails, duplicateSlugMessage, mediaPositions, mediaProblem, pageProblem,
  type CategoryFields, type PageFields, type PageMedia,
} from '../../web/lib/product-page-core';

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

// ---------------------------------------------------------------------------------------------
// Product pages: the text, prices, photos and categories of one website product (web_product_groups,
// web_media, web_collection_items) and the categories themselves (web_collections). Rules live in
// web/lib/product-page-core.ts. Shop devices write these tables directly (migration 025's RLS).
// ---------------------------------------------------------------------------------------------
export interface WebGroupSummary {
  id: string;
  title: string;
  slug: string;
  isPublished: boolean;
  photos: number;
}

/** groupId → what the Products tab shows about the page (live or hidden, how many photos). */
export async function fetchWebGroupSummaries(): Promise<Record<string, WebGroupSummary>> {
  const [{ data: groups, error }, { data: media, error: e2 }] = await Promise.all([
    supabase.from('web_product_groups').select('id, title, slug, is_published'),
    supabase.from('web_media').select('group_id'),
  ]);
  if (error) throw error;
  if (e2) throw e2;
  const photos = new Map<string, number>();
  for (const m of (media ?? []) as { group_id: string }[]) photos.set(m.group_id, (photos.get(m.group_id) ?? 0) + 1);
  const out: Record<string, WebGroupSummary> = {};
  for (const g of (groups ?? []) as { id: string; title: string; slug: string; is_published: boolean }[]) {
    out[g.id] = { id: g.id, title: g.title, slug: g.slug, isPublished: g.is_published, photos: photos.get(g.id) ?? 0 };
  }
  return out;
}

export interface WebGroupPage {
  fields: PageFields;
  media: PageMedia[];
  categoryIds: string[];
  /** The stored details object, so settings in it (like "Only N left") survive a save */
  rawDetails: Record<string, unknown>;
}

const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

export async function fetchWebGroupPage(groupId: string): Promise<WebGroupPage> {
  const [{ data: g, error }, { data: media, error: e2 }, { data: items, error: e3 }] = await Promise.all([
    supabase.from('web_product_groups')
      .select('title, slug, section, description, details, web_price, compare_at_price, sort, is_published')
      .eq('id', groupId).single(),
    supabase.from('web_media').select('id, color, kind, url, poster_url, alt, position').eq('group_id', groupId)
      .order('color', { nullsFirst: true }).order('position'),
    supabase.from('web_collection_items').select('collection_id').eq('group_id', groupId),
  ]);
  if (error) throw error;
  if (e2) throw e2;
  if (e3) throw e3;
  const rawDetails = ((g.details ?? {}) as Record<string, unknown>);
  return {
    fields: {
      title: g.title ?? '',
      slug: g.slug ?? '',
      section: (g.section ?? 'CLOTHING') as PageFields['section'],
      description: g.description ?? '',
      webPrice: numOrNull(g.web_price),
      compareAtPrice: numOrNull(g.compare_at_price),
      sort: Number(g.sort ?? 0),
      isPublished: !!g.is_published,
      details: displayDetails(rawDetails),
    },
    media: ((media ?? []) as { id: string; color: string | null; kind: 'IMAGE' | 'VIDEO'; url: string; poster_url: string | null; alt: string | null }[])
      .map(m => ({ id: m.id, color: m.color, kind: m.kind, url: m.url, posterUrl: m.poster_url, alt: m.alt ?? '' })),
    categoryIds: ((items ?? []) as { collection_id: string }[]).map(i => i.collection_id),
    rawDetails,
  };
}

/**
 * Save the whole page: its fields, its photo list (photos taken out are deleted, the rest stored in the order shown)
 * and which categories it is in. Reads the details again first so an "Only N left" number set meanwhile is kept.
 */
export async function saveWebGroupPage(groupId: string, page: { fields: PageFields; media: PageMedia[]; categoryIds: string[] }): Promise<void> {
  const problem = pageProblem(page.fields) ?? mediaProblem(page.media);
  if (problem) throw new Error(problem);

  const { data: cur, error: e0 } = await supabase.from('web_product_groups').select('details').eq('id', groupId).single();
  if (e0) throw e0;
  const f = page.fields;
  const { error: e1 } = await supabase.from('web_product_groups').update({
    title: f.title.trim(),
    slug: f.slug,
    section: f.section,
    description: f.description.trim(),
    web_price: f.webPrice,
    compare_at_price: f.compareAtPrice,
    sort: f.sort,
    is_published: f.isPublished,
    details: detailsWithRows(cur?.details, f.details),
    updated_at: new Date().toISOString(),
  }).eq('id', groupId);
  if (e1) { const dup = duplicateSlugMessage(e1, 'page'); throw dup ? new Error(dup) : e1; }

  // Photos: delete what was removed, update what stayed, add what is new.
  const { data: existing, error: e2 } = await supabase.from('web_media').select('id').eq('group_id', groupId);
  if (e2) throw e2;
  const keep = new Set(page.media.filter(m => m.id).map(m => m.id as string));
  const gone = ((existing ?? []) as { id: string }[]).map(r => r.id).filter(id => !keep.has(id));
  if (gone.length) {
    const { error } = await supabase.from('web_media').delete().in('id', gone);
    if (error) throw error;
  }
  const positions = mediaPositions(page.media);
  for (let i = 0; i < page.media.length; i++) {
    const m = page.media[i];
    const row = { group_id: groupId, color: m.color, kind: m.kind, url: m.url.trim(), poster_url: m.posterUrl, alt: m.alt.trim(), position: positions[i] };
    const { error } = m.id
      ? await supabase.from('web_media').update(row).eq('id', m.id)
      : await supabase.from('web_media').insert(row);
    if (error) throw error;
  }

  // Categories: leave the ones it stays in (keeps their order), drop the rest, add new ones at the end.
  const { data: items, error: e3 } = await supabase.from('web_collection_items').select('collection_id').eq('group_id', groupId);
  if (e3) throw e3;
  const had = new Set(((items ?? []) as { collection_id: string }[]).map(i => i.collection_id));
  const want = new Set(page.categoryIds);
  const drop = [...had].filter(id => !want.has(id));
  if (drop.length) {
    const { error } = await supabase.from('web_collection_items').delete().eq('group_id', groupId).in('collection_id', drop);
    if (error) throw error;
  }
  for (const cid of [...want].filter(id => !had.has(id))) {
    const { count } = await supabase.from('web_collection_items').select('group_id', { count: 'exact', head: true }).eq('collection_id', cid);
    const { error } = await supabase.from('web_collection_items').insert({ collection_id: cid, group_id: groupId, position: count ?? 0 });
    if (error) throw error;
  }
}

/** Show or hide one product page on the website (its colours keep their own "On website" ticks). */
export async function setWebGroupPublished(groupId: string, published: boolean): Promise<void> {
  const { error } = await supabase.from('web_product_groups')
    .update({ is_published: published, updated_at: new Date().toISOString() }).eq('id', groupId);
  if (error) throw error;
}

export interface WebCategory extends CategoryFields {
  id: string;
  products: number;
}

export async function fetchWebCategories(): Promise<WebCategory[]> {
  const { data, error } = await supabase.from('web_collections')
    .select('id, slug, title, description, image_url, is_published, show_in_menu, sort, web_collection_items(group_id)')
    .order('sort').order('title');
  if (error) throw error;
  return ((data ?? []) as unknown as {
    id: string; slug: string; title: string; description: string; image_url: string | null; is_published: boolean;
    show_in_menu: boolean; sort: number; web_collection_items: { group_id: string }[] | null;
  }[]).map(c => ({
    id: c.id, slug: c.slug, title: c.title, description: c.description ?? '', imageUrl: c.image_url,
    isPublished: c.is_published, showInMenu: c.show_in_menu, sort: c.sort ?? 0, products: c.web_collection_items?.length ?? 0,
  }));
}

/** Add (no id) or change a category. Returns its id. */
export async function saveWebCategory(c: CategoryFields): Promise<string> {
  const problem = categoryProblem(c);
  if (problem) throw new Error(problem);
  const row = {
    title: c.title.trim(), slug: c.slug, description: c.description.trim(), image_url: c.imageUrl || null,
    is_published: c.isPublished, show_in_menu: c.showInMenu, sort: c.sort, updated_at: new Date().toISOString(),
  };
  const res = c.id
    ? await supabase.from('web_collections').update(row).eq('id', c.id).select('id').single()
    : await supabase.from('web_collections').insert(row).select('id').single();
  if (res.error) { const dup = duplicateSlugMessage(res.error, 'category'); throw dup ? new Error(dup) : res.error; }
  return (res.data as { id: string }).id;
}

/** Delete a category. Its products stay on the website; they just leave this category. */
export async function deleteWebCategory(id: string): Promise<void> {
  const { error } = await supabase.from('web_collections').delete().eq('id', id);
  if (error) throw error;
}
