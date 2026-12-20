'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCart } from '@/components/cart';
import { useQuote } from '@/components/use-quote';
import { formatLKR } from '@/lib/money';

const KEY = 'hl_checkout_v1';

/** Coupon and gift card codes the shopper has entered, carried from the bag into checkout. */
export function readCodes(): { coupon: string; giftCard: string } {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? '{}');
    return { coupon: String(v.coupon ?? ''), giftCard: String(v.giftCard ?? '') };
  } catch {
    return { coupon: '', giftCard: '' };
  }
}
export function saveCodes(c: { coupon: string; giftCard: string }) {
  try { sessionStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ }
}

export function BagView() {
  const cart = useCart();
  const [coupon, setCoupon] = useState('');
  const [applied, setApplied] = useState('');
  useEffect(() => { const c = readCodes(); setCoupon(c.coupon); setApplied(c.coupon); }, []);

  const { quote, error, loading } = useQuote(
    { lines: cart.lines, couponCode: applied, giftCardCode: '', fulfilment: 'PICKUP', district: '', paymentMethod: 'COD' },
    cart.ready,
  );

  // Drop lines that are gone or no longer sellable so the bag never holds something that can't be bought.
  useEffect(() => {
    if (!quote) return;
    for (const l of quote.lines) {
      if (l.issue === 'UNAVAILABLE') cart.remove(l.productId);
      else if (l.issue === 'REDUCED' && l.quantity > 0) cart.setQuantity(l.productId, l.quantity);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote]);

  if (!cart.ready) return <p className="text-neutral-500">Loading…</p>;
  if (cart.lines.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-neutral-600">Your bag is empty.</p>
        <Link href="/" className="mt-4 inline-block bg-neutral-900 px-6 py-3 text-sm text-white">Start shopping</Link>
      </div>
    );
  }

  const p = quote?.price;
  return (
    <div className="grid gap-8 md:grid-cols-[1fr_20rem]">
      <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
        {(quote?.lines ?? cart.lines.map(l => ({ productId: l.productId, groupId: '', slug: '', title: 'Loading…', color: '', size: '', imageUrl: null, unitPrice: 0, quantity: l.quantity, available: 99, issue: null }))).map(l => (
          <li key={l.productId} className="flex gap-4 py-4">
            <div className="h-28 w-20 shrink-0 overflow-hidden bg-neutral-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {l.imageUrl && <img src={l.imageUrl} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              {l.slug ? <Link href={`/products/${l.slug}`} className="font-medium hover:underline">{l.title}</Link> : <span className="font-medium">{l.title}</span>}
              <p className="text-sm text-neutral-500">{[l.color, l.size].filter(Boolean).join(' · ')}</p>
              {l.issue === 'SOLD_OUT' && <p className="mt-1 text-sm text-red-600">Sold out. Please remove it.</p>}
              {l.issue === 'REDUCED' && <p className="mt-1 text-sm text-amber-700">Only {l.available} left; we’ve updated the quantity.</p>}
              <div className="mt-auto flex items-center justify-between pt-2">
                <div className="inline-flex items-center border border-neutral-300">
                  <button aria-label="Fewer" className="px-3 py-1" onClick={() => cart.setQuantity(l.productId, Math.max(1, l.quantity - 1))} disabled={l.quantity <= 1}>−</button>
                  <span className="min-w-8 text-center text-sm" aria-live="polite">{l.quantity}</span>
                  <button aria-label="More" className="px-3 py-1" onClick={() => cart.setQuantity(l.productId, l.quantity + 1)} disabled={l.quantity >= Math.min(10, l.available)}>+</button>
                </div>
                <div className="text-right text-sm">
                  <p>{formatLKR(l.unitPrice * l.quantity)}</p>
                  <button onClick={() => cart.remove(l.productId)} className="text-neutral-500 underline">Remove</button>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <aside className="space-y-4 self-start border border-neutral-200 p-4" aria-live="polite">
        <h2 className="font-medium">Summary</h2>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <dl className="space-y-1 text-sm">
          <Row label="Items" value={p ? formatLKR(p.itemsSubtotal) : '…'} />
          {p && p.offerDiscount > 0 && <Row label={`Offers (${p.appliedOffers.map(o => o.name).join(', ')})`} value={`− ${formatLKR(p.offerDiscount)}`} />}
          {p && p.couponDiscount > 0 && <Row label={`Code ${quote?.couponCode ?? ''}`} value={`− ${formatLKR(p.couponDiscount)}`} />}
          <Row label="Delivery" value="Calculated at checkout" muted />
        </dl>
        <form
          className="flex gap-2"
          onSubmit={e => { e.preventDefault(); const v = coupon.trim().toUpperCase(); setApplied(v); saveCodes({ ...readCodes(), coupon: v }); }}
        >
          <input
            value={coupon} onChange={e => setCoupon(e.target.value)} placeholder="Discount code" aria-label="Discount code"
            className="min-w-0 flex-1 border border-neutral-300 px-3 py-2 text-sm uppercase outline-none focus:border-neutral-900"
          />
          <button className="border border-neutral-900 px-3 py-2 text-sm">Apply</button>
        </form>
        {quote?.couponMessage && <p className="text-sm text-red-600">{quote.couponMessage}</p>}
        <Link
          href="/checkout" aria-disabled={!quote?.ok || loading}
          className={`block bg-neutral-900 px-6 py-3 text-center text-sm font-medium text-white ${!quote?.ok ? 'pointer-events-none opacity-40' : ''}`}
        >Checkout</Link>
      </aside>
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${muted ? 'text-neutral-500' : ''}`}>
      <dt>{label}</dt><dd className="shrink-0">{value}</dd>
    </div>
  );
}
