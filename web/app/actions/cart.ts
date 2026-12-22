'use server';

import { buildQuote, availablePaymentMethods, type Quote, type QuoteInput } from '@/lib/orders';
import { isDbConfigured } from '@/lib/supabase-server';
import { priceOrder, type PaymentMethod } from '@/lib/checkout-core';
import { DEMO_OFFER_RULES, demoVariant, isDemo } from '@/lib/demo-catalog';
import { toOfferRule } from '@/lib/offers-core';

const METHODS: PaymentMethod[] = ['COD', 'Online Transfer', 'PayHere', 'Koko', 'MintPay'];

/** Prices a bag from the database. The browser sends only product ids, quantities and codes. */
export async function quoteAction(raw: QuoteInput): Promise<(Quote & { methods: PaymentMethod[] }) | { error: string }> {
  if (isDemo()) return demoQuote(raw);
  if (!isDbConfigured()) return { error: 'The shop is not connected yet.' };
  const lines = Array.isArray(raw?.lines) ? raw.lines.slice(0, 40) : [];
  const methods = availablePaymentMethods();
  const paymentMethod = METHODS.includes(raw?.paymentMethod) && methods.includes(raw.paymentMethod) ? raw.paymentMethod : methods[0];
  try {
    const quote = await buildQuote({
      lines: lines.map(l => ({ productId: String(l?.productId ?? ''), quantity: Number(l?.quantity) })),
      couponCode: typeof raw?.couponCode === 'string' ? raw.couponCode.slice(0, 40) : undefined,
      giftCardCode: typeof raw?.giftCardCode === 'string' ? raw.giftCardCode.slice(0, 40) : undefined,
      fulfilment: raw?.fulfilment === 'PICKUP' ? 'PICKUP' : 'DELIVERY',
      district: typeof raw?.district === 'string' ? raw.district.slice(0, 60) : '',
      paymentMethod,
      customerPhone: typeof raw?.customerPhone === 'string' ? raw.customerPhone.slice(0, 20) : undefined,
    });
    return { ...quote, methods };
  } catch {
    return { error: 'We couldn’t price your bag just now. Please try again.' };
  }
}

/** Design previews only (no database): prices the sample catalogue so the bag and checkout pages can be seen. */
function demoQuote(raw: QuoteInput): Quote & { methods: PaymentMethod[] } {
  const lines = (Array.isArray(raw?.lines) ? raw.lines.slice(0, 40) : []).flatMap(l => {
    const hit = demoVariant(String(l?.productId ?? ''));
    if (!hit) return [];
    const quantity = Math.max(1, Math.min(10, Number(l?.quantity) || 1));
    return [{
      productId: hit.variant.productId, groupId: hit.product.id, slug: hit.product.slug, title: hit.product.title,
      color: hit.variant.color, size: hit.variant.size,
      imageUrl: hit.product.media.find(m => m.kind === 'IMAGE' && m.color === hit.variant.color)?.url ?? null, unitPrice: hit.variant.price, quantity,
      available: hit.variant.stock, issue: hit.variant.stock <= 0 ? ('SOLD_OUT' as const) : null,
    }];
  });
  const price = priceOrder({
    lines: lines.map(l => ({ productId: l.productId, groupId: l.groupId, quantity: l.quantity, unitPrice: l.unitPrice })),
    offers: DEMO_OFFER_RULES.map(toOfferRule), coupon: null, fulfilment: raw?.fulfilment === 'PICKUP' ? 'PICKUP' : 'DELIVERY', district: String(raw?.district ?? ''),
    rates: [{ district: null, fee: 450, freeOver: 15000 }], additions: [], paymentMethod: 'COD', giftCardBalance: 0,
  });
  return {
    lines, price, couponCode: null, couponMessage: raw?.couponCode ? 'Codes work once the shop is connected.' : null,
    giftCard: null, giftCardMessage: null, freeShippingFrom: 15000, ok: lines.length > 0 && lines.every(l => !l.issue),
    methods: ['COD', 'Online Transfer', 'PayHere'],
  };
}
