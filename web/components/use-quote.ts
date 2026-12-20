'use client';

import { useEffect, useRef, useState } from 'react';
import { quoteAction } from '@/app/actions/cart';
import type { Quote } from '@/lib/orders';
import type { Fulfilment, PaymentMethod } from '@/lib/checkout-core';
import type { BagLine } from './cart';

export type LiveQuote = Quote & { methods: PaymentMethod[] };

export interface QuoteParams {
  lines: BagLine[];
  couponCode: string;
  giftCardCode: string;
  fulfilment: Fulfilment;
  district: string;
  paymentMethod: PaymentMethod;
}

/** Re-prices the bag on the server whenever something that changes the price changes (debounced, latest wins). */
export function useQuote(params: QuoteParams, enabled = true) {
  const [quote, setQuote] = useState<LiveQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const key = JSON.stringify(params);

  useEffect(() => {
    if (!enabled) return;
    if (params.lines.length === 0) { setQuote(null); setLoading(false); return; }
    const mine = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await quoteAction({
        lines: params.lines,
        couponCode: params.couponCode || undefined,
        giftCardCode: params.giftCardCode || undefined,
        fulfilment: params.fulfilment,
        district: params.district,
        paymentMethod: params.paymentMethod,
      }).catch(() => ({ error: 'We couldn’t price your bag just now.' }));
      if (mine !== seq.current) return;
      if ('error' in r) { setError(r.error); } else { setError(null); setQuote(r); }
      setLoading(false);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the serialised params
  }, [key, enabled]);

  return { quote, error, loading };
}
