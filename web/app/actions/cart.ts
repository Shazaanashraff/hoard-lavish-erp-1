'use server';

import { buildQuote, availablePaymentMethods, type Quote, type QuoteInput } from '@/lib/orders';
import { isDbConfigured } from '@/lib/supabase-server';
import type { PaymentMethod } from '@/lib/checkout-core';

const METHODS: PaymentMethod[] = ['COD', 'Online Transfer', 'PayHere', 'Koko', 'MintPay'];

/** Prices a bag from the database. The browser sends only product ids, quantities and codes. */
export async function quoteAction(raw: QuoteInput): Promise<(Quote & { methods: PaymentMethod[] }) | { error: string }> {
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
