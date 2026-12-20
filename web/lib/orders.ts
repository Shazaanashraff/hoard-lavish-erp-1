import 'server-only';
import { db } from './supabase-server';
import { getSettings } from './catalog';
import { resolvePrice } from './catalog-core';
import {
  priceOrder, type Fulfilment, type PaymentMethod, type PriceResult,
} from './checkout-core';
import { findAutomaticCoupon, findCoupon, findGiftCard, loadAdditions, loadLiveOffers, loadShippingRates } from './store-data';
import { isPayhereConfigured } from './payhere';

export interface CartLineInput { productId: string; quantity: number }

export interface QuoteInput {
  lines: CartLineInput[];
  couponCode?: string;
  giftCardCode?: string;
  fulfilment: Fulfilment;
  district: string;
  paymentMethod: PaymentMethod;
  customerPhone?: string;
}

export interface QuoteLine {
  productId: string;
  groupId: string;
  slug: string;
  title: string;
  color: string;
  size: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  available: number;
  /** Set when the line can't be bought as asked. */
  issue: 'SOLD_OUT' | 'REDUCED' | 'UNAVAILABLE' | null;
}

export interface Quote {
  lines: QuoteLine[];
  price: PriceResult;
  couponCode: string | null;
  couponMessage: string | null;
  giftCard: { id: string; balance: number } | null;
  giftCardMessage: string | null;
  freeShippingFrom: number | null;
  ok: boolean;
}

export const MAX_PER_LINE = 10;

/** Payment methods a shopper can choose right now. Koko and MintPay appear once those merchant accounts exist. */
export function availablePaymentMethods(): PaymentMethod[] {
  const list: PaymentMethod[] = ['COD', 'Online Transfer'];
  if (isPayhereConfigured()) list.push('PayHere');
  return list;
}

interface VariantRow {
  product_id: string;
  group_id: string;
  web_price: number | string | null;
  products: { name: string; price: number | string; color: string | null; size: string | null } | null;
  web_product_groups: { slug: string; title: string; web_price: number | string | null; is_published: boolean } | null;
}

/** Re-price a cart from the database. Nothing the browser says about money is trusted. */
export async function buildQuote(input: QuoteInput): Promise<Quote> {
  const settings = await getSettings();
  const merged = new Map<string, number>();
  for (const l of input.lines) {
    if (!/^[0-9a-f-]{36}$/i.test(l.productId)) continue;
    const q = Math.floor(Number(l.quantity));
    if (q > 0) merged.set(l.productId, Math.min(MAX_PER_LINE, (merged.get(l.productId) ?? 0) + q));
  }
  const ids = [...merged.keys()];
  const branchId = settings.fulfilmentBranchId;

  const [{ data: variants }, { data: stock }, { data: media }] = ids.length && branchId
    ? await Promise.all([
        db()
          .from('web_product_variants')
          .select('product_id, group_id, web_price, products(name, price, color, size), web_product_groups(slug, title, web_price, is_published)')
          .eq('is_published', true)
          .in('product_id', ids),
        db().from('product_branch_stock').select('product_id, quantity').eq('branch_id', branchId).in('product_id', ids),
        db().from('web_media').select('group_id, color, url, position').eq('kind', 'IMAGE').order('position'),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const vmap = new Map((variants as unknown as VariantRow[] ?? []).map(v => [v.product_id, v]));
  const smap = new Map((stock ?? []).map(s => [s.product_id as string, Number(s.quantity)]));
  const imageFor = (groupId: string, color: string) => {
    const rows = (media ?? []).filter(m => m.group_id === groupId);
    return (rows.find(m => m.color && m.color === color) ?? rows[0])?.url ?? null;
  };

  const lines: QuoteLine[] = ids.map(productId => {
    const want = merged.get(productId)!;
    const v = vmap.get(productId);
    if (!v || !v.products || !v.web_product_groups?.is_published) {
      return { productId, groupId: '', slug: '', title: 'No longer available', color: '', size: '', imageUrl: null, unitPrice: 0, quantity: 0, available: 0, issue: 'UNAVAILABLE' as const };
    }
    const available = Math.max(0, smap.get(productId) ?? 0);
    const quantity = Math.min(want, available);
    const color = (v.products.color ?? '').trim();
    return {
      productId,
      groupId: v.group_id,
      slug: v.web_product_groups.slug,
      title: v.web_product_groups.title,
      color,
      size: (v.products.size ?? '').trim(),
      imageUrl: imageFor(v.group_id, color),
      unitPrice: resolvePrice(
        v.web_price === null ? null : Number(v.web_price),
        v.web_product_groups.web_price === null ? null : Number(v.web_product_groups.web_price),
        Number(v.products.price),
      ),
      quantity,
      available,
      issue: available <= 0 ? ('SOLD_OUT' as const) : quantity < want ? ('REDUCED' as const) : null,
    };
  });
  const buyable = lines.filter(l => l.quantity > 0);

  const [{ rules }, rates, additions] = await Promise.all([
    branchId ? loadLiveOffers(branchId) : Promise.resolve({ rules: [] }),
    loadShippingRates(),
    loadAdditions(),
  ]);

  // Coupon: the code the shopper typed, else the best automatic discount.
  let coupon = null as Awaited<ReturnType<typeof findCoupon>>;
  let couponMessage: string | null = null;
  if (input.couponCode?.trim()) {
    coupon = await findCoupon(input.couponCode, input.customerPhone);
    if (!coupon) couponMessage = 'That code isn’t valid.';
  } else {
    coupon = await findAutomaticCoupon();
  }

  let gift: { id: string; balance: number } | null = null;
  let giftCardMessage: string | null = null;
  if (input.giftCardCode?.trim()) {
    const g = await findGiftCard(input.giftCardCode);
    if (g) gift = { id: g.id, balance: g.balance };
    else giftCardMessage = 'That gift card isn’t valid or has no balance.';
  }

  const price = priceOrder({
    lines: buyable.map(l => ({ productId: l.productId, groupId: l.groupId, quantity: l.quantity, unitPrice: l.unitPrice })),
    offers: rules,
    coupon,
    fulfilment: input.fulfilment,
    district: input.district,
    rates,
    additions,
    paymentMethod: input.paymentMethod,
    giftCardBalance: gift?.balance ?? 0,
  });
  if (price.couponRejected === 'MIN_SPEND') couponMessage = 'Your order is below the minimum for this code.';
  if (price.couponRejected === 'NOT_WITH_OFFERS') couponMessage = 'This code can’t be combined with the offers already in your bag.';
  const couponApplied = coupon && !price.couponRejected && (price.couponDiscount > 0 || coupon.type === 'FREE_SHIPPING');

  const deliveryRate = input.fulfilment === 'DELIVERY' ? rates.find(r => r.district?.toLowerCase() === input.district.trim().toLowerCase()) ?? rates.find(r => !r.district) : null;

  return {
    lines,
    price,
    couponCode: couponApplied ? coupon!.code : null,
    couponMessage,
    giftCard: gift,
    giftCardMessage,
    freeShippingFrom: deliveryRate?.freeOver ?? null,
    ok: buyable.length > 0 && lines.every(l => !l.issue),
  };
}

/** What the confirmation / tracking page may show. No costs, no staff notes, no internal ids. */
export interface OrderView {
  orderNumber: string;
  status: string;
  fulfilment: Fulfilment;
  customerName: string;
  paymentMethod: string;
  paymentStatus: string;
  total: number;
  itemsSubtotal: number;
  offerDiscount: number;
  couponDiscount: number;
  giftCardAmount: number;
  shippingFee: number;
  additionsTotal: number;
  courier: string | null;
  trackingNumber: string | null;
  reservedUntil: string | null;
  placedAt: string;
  address: { line1?: string; line2?: string; city?: string; district?: string; postalCode?: string };
  items: Array<{ name: string; color: string; size: string; quantity: number; unitPrice: number }>;
  timeline: Array<{ status: string; at: string }>;
  phoneLast4: string;
}

export async function loadOrderView(orderNumber: string): Promise<OrderView | null> {
  const { data: o } = await db().from('web_orders').select('*').eq('order_number', orderNumber).maybeSingle();
  if (!o) return null;
  const [{ data: items }, { data: events }] = await Promise.all([
    db().from('web_order_items').select('product_name, color, size, quantity, unit_price').eq('order_id', o.id),
    db().from('web_order_events').select('type, to_status, created_at').eq('order_id', o.id).eq('type', 'STATUS').order('created_at'),
  ]);
  return {
    orderNumber: o.order_number,
    status: o.status,
    fulfilment: o.fulfilment,
    customerName: o.customer_name,
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    total: Number(o.total_amount),
    itemsSubtotal: Number(o.items_subtotal),
    offerDiscount: Number(o.offer_discount),
    couponDiscount: Number(o.coupon_discount),
    giftCardAmount: Number(o.gift_card_amount),
    shippingFee: Number(o.shipping_fee),
    additionsTotal: Number(o.additions_total),
    courier: o.courier,
    trackingNumber: o.tracking_number,
    reservedUntil: o.reserved_until,
    placedAt: o.placed_at,
    address: (o.shipping_address ?? {}) as OrderView['address'],
    items: (items ?? []).map(i => ({ name: i.product_name, color: i.color, size: i.size, quantity: i.quantity, unitPrice: Number(i.unit_price) })),
    timeline: (events ?? []).filter(e => e.to_status).map(e => ({ status: e.to_status as string, at: e.created_at as string })),
    phoneLast4: String(o.phone ?? '').slice(-4),
  };
}
