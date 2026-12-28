'use server';

import { db, isDbConfigured } from '@/lib/supabase-server';
import { isDemo } from '@/lib/demo-catalog';
import { buildQuote, availablePaymentMethods, type CartLineInput } from '@/lib/orders';
import { normalizePhone, toLocalPhone, type Fulfilment, type PaymentMethod } from '@/lib/checkout-core';
import { getSettings } from '@/lib/catalog';
import { getSessionCustomer, grantOrderAccess } from '@/lib/session';
import { sendReceipt } from '@/lib/receipt-email';

export interface PlaceOrderInput {
  lines: CartLineInput[];
  couponCode?: string;
  giftCardCode?: string;
  fulfilment: Fulfilment;
  paymentMethod: PaymentMethod;
  name: string;
  phone: string;
  email?: string;
  address: { line1: string; line2?: string; city: string; district: string; postalCode?: string; landmark?: string };
  note?: string;
  attribution?: { source?: string; medium?: string; campaign?: string; adId?: string; referrer?: string; landingPath?: string };
}

export type PlaceOrderResult =
  | { ok: true; orderNumber: string }
  | { ok: false; error: string; field?: 'name' | 'phone' | 'email' | 'address' | 'bag' };

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export async function placeOrderAction(raw: PlaceOrderInput): Promise<PlaceOrderResult> {
  if (isDemo()) return { ok: false, error: 'This is a design preview, so orders are switched off.' };
  if (!isDbConfigured()) return { ok: false, error: 'The shop is not connected yet.' };

  const name = clean(raw?.name, 80);
  if (name.length < 2) return { ok: false, error: 'Please enter your name.', field: 'name' };
  const phone94 = normalizePhone(clean(raw?.phone, 20));
  if (!phone94) return { ok: false, error: 'Enter a Sri Lankan mobile number, like 077 123 4567.', field: 'phone' };
  const email = clean(raw?.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'That email doesn’t look right.', field: 'email' };

  const fulfilment: Fulfilment = raw?.fulfilment === 'PICKUP' ? 'PICKUP' : 'DELIVERY';
  const a = raw?.address ?? ({} as PlaceOrderInput['address']);
  const address = {
    line1: clean(a.line1, 120), line2: clean(a.line2, 120), city: clean(a.city, 60),
    district: clean(a.district, 60), postalCode: clean(a.postalCode, 12), landmark: clean(a.landmark, 120),
  };
  if (fulfilment === 'DELIVERY' && (!address.line1 || !address.city || !address.district)) {
    return { ok: false, error: 'Please complete your delivery address.', field: 'address' };
  }

  const methods = availablePaymentMethods();
  const paymentMethod = methods.includes(raw?.paymentMethod) ? raw.paymentMethod : null;
  if (!paymentMethod) return { ok: false, error: 'Please choose a payment method.' };

  const localPhone = toLocalPhone(phone94);
  const lines = Array.isArray(raw?.lines) ? raw.lines.slice(0, 40) : [];
  const quote = await buildQuote({
    lines: lines.map(l => ({ productId: String(l?.productId ?? ''), quantity: Number(l?.quantity) })),
    couponCode: clean(raw?.couponCode, 40) || undefined,
    giftCardCode: clean(raw?.giftCardCode, 40) || undefined,
    fulfilment,
    district: address.district,
    paymentMethod,
    customerPhone: localPhone,
  });
  if (!quote.ok) {
    const bad = quote.lines.find(l => l.issue);
    return {
      ok: false,
      field: 'bag',
      error: bad
        ? bad.issue === 'REDUCED'
          ? `Only ${bad.available} of “${bad.title}” ${bad.available === 1 ? 'is' : 'are'} left. Please update your bag.`
          : `“${bad.title}” is sold out. Please remove it from your bag.`
        : 'Your bag is empty.',
    };
  }
  if (raw?.couponCode?.trim() && quote.couponMessage) return { ok: false, error: quote.couponMessage };
  if (raw?.giftCardCode?.trim() && quote.giftCardMessage) return { ok: false, error: quote.giftCardMessage };

  const settings = await getSettings();
  const customerSession = await getSessionCustomer();
  const { data: customerId, error: custErr } = await db().rpc('fn_web_upsert_customer', {
    p_phone: localPhone, p_name: customerSession?.name || name, p_email: email,
  });
  if (custErr) return { ok: false, error: 'We couldn’t save your details. Please try again.' };

  const p = quote.price;
  const at = raw?.attribution ?? {};
  const orderPayload = {
    fulfilment,
    branch_id: fulfilment === 'PICKUP' && settings.pickupBranchId ? settings.pickupBranchId : settings.fulfilmentBranchId,
    customer_id: customerId,
    customer_name: name,
    phone: localPhone,
    email,
    shipping_address: fulfilment === 'DELIVERY' ? address : {},
    items_subtotal: p.itemsSubtotal,
    offer_discount: p.offerDiscount,
    applied_offers: p.appliedOffers,
    coupon_id: quote.couponCode ? (await couponId(quote.couponCode)) : null,
    coupon_code: quote.couponCode,
    coupon_discount: p.couponDiscount,
    gift_card_id: quote.giftCard && p.giftCardAmount > 0 ? quote.giftCard.id : null,
    gift_card_amount: p.giftCardAmount,
    shipping_fee: p.shippingFee,
    additions: p.additions,
    additions_total: p.additionsTotal,
    total_amount: p.total,
    payment_method: paymentMethod,
    customer_note: clean(raw?.note, 300),
    source: clean(at.source, 40), medium: clean(at.medium, 40), campaign: clean(at.campaign, 80), ad_id: clean(at.adId, 60),
    attribution: { referrer: clean(at.referrer, 200), landing: clean(at.landingPath, 200) },
  };
  const items = p.lines.map(l => ({
    product_id: l.productId,
    group_id: l.groupId,
    quantity: l.quantity,
    unit_price: l.unitPrice,
    discount: l.couponShare,
    offer_discount: l.offerDiscount,
    offer_id: l.offerId,
  }));

  const { data, error } = await db().rpc('fn_web_place_order', { p_order: orderPayload, p_items: items });
  if (error) return { ok: false, error: friendlyOrderError(error.message) };
  const orderNumber = (data as { order_number: string }).order_number;
  await grantOrderAccess(orderNumber);
  // card payments get their receipt once PayHere confirms them (api/payhere/notify)
  if (paymentMethod === 'COD' || paymentMethod === 'Online Transfer') await sendReceipt(orderNumber);
  return { ok: true, orderNumber };
}

async function couponId(code: string): Promise<string | null> {
  const { data } = await db().from('web_coupons').select('id').eq('code', code).maybeSingle();
  return data?.id ?? null;
}

function friendlyOrderError(message: string): string {
  if (message.includes('OUT_OF_STOCK')) return 'Someone just bought the last one. Please review your bag.';
  if (message.includes('COUPON_UNAVAILABLE')) return 'That code has just been used up.';
  if (message.includes('GIFT_CARD')) return 'Your gift card can’t cover that amount any more. Please check it again.';
  return 'We couldn’t place your order. Nothing was charged. Please try again.';
}
