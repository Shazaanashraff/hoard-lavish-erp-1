'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCart } from '@/components/cart';
import { useQuote } from '@/components/use-quote';
import { formatLKR } from '@/lib/money';
import { Garment } from '@/components/garment';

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

  if (!cart.ready) return <p className="text-muted">Loading…</p>;
  if (cart.lines.length === 0) {
    return (
      <div className="grid justify-items-center gap-2 py-16 text-center">
        <p className="font-display text-[28px] font-medium tracking-[-0.04em] md:text-[40px]">Your bag is empty.</p>
        <p className="text-muted">Have a look at what is new.</p>
        <Link href="/" className="btn mt-6">Start shopping</Link>
      </div>
    );
  }

  const p = quote?.price;
  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_400px] md:gap-16">
      <ul className="divide-y divide-line border-y border-line2">
        {(quote?.lines ?? cart.lines.map(l => ({ productId: l.productId, groupId: '', slug: '', title: 'Loading…', color: '', size: '', imageUrl: null, unitPrice: 0, quantity: l.quantity, available: 99, issue: null }))).map(l => (
          <li key={l.productId} className="flex gap-4 py-5 md:gap-6">
            <div className="aspect-[3/4] w-24 shrink-0 overflow-hidden md:w-32">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {l.imageUrl ? <img src={l.imageUrl} alt="" className="h-full w-full object-cover" /> : <Garment title={l.title} color={l.color} />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              {l.slug ? <Link href={`/products/${l.slug}`} className="text-[15px] font-medium hover:underline">{l.title}</Link> : <span className="text-[15px] font-medium">{l.title}</span>}
              <p className="text-sm text-muted">{[l.color, l.size].filter(Boolean).join(' · ')}</p>
              {l.issue === 'SOLD_OUT' && <p className="mt-1 text-sm text-danger">Sold out. Please remove it.</p>}
              {l.issue === 'REDUCED' && <p className="mt-1 text-sm text-gold">Only {l.available} left; we’ve updated the quantity.</p>}
              <div className="mt-auto flex items-center justify-between pt-2">
                <div className="inline-flex h-11 items-center rounded-full border border-line2 bg-paper">
                  <button aria-label="Fewer" className="grid h-11 w-11 place-items-center disabled:opacity-30" onClick={() => cart.setQuantity(l.productId, Math.max(1, l.quantity - 1))} disabled={l.quantity <= 1}>−</button>
                  <span className="min-w-8 text-center text-sm" aria-live="polite">{l.quantity}</span>
                  <button aria-label="More" className="grid h-11 w-11 place-items-center disabled:opacity-30" onClick={() => cart.setQuantity(l.productId, l.quantity + 1)} disabled={l.quantity >= Math.min(10, l.available)}>+</button>
                </div>
                <div className="text-right text-sm">
                  <p>{formatLKR(l.unitPrice * l.quantity)}</p>
                  <button onClick={() => cart.remove(l.productId)} className="mt-1 text-[13px] text-muted underline underline-offset-4">Remove</button>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <aside className="space-y-5 self-start rounded-[10px] bg-paper p-5 md:sticky md:top-28 md:p-7" aria-live="polite">
        <h2 className="text-[22px] md:text-[26px]">Summary</h2>
        {error && <p className="text-sm text-danger">{error}</p>}
        <dl className="space-y-2 text-[15px]">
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
            className="min-h-[50px] min-w-0 flex-1 border border-line2 px-4 text-[15px] uppercase outline-none focus:border-ink"
          />
          <button className="btn-line btn-sm min-h-[50px]">Apply</button>
        </form>
        {quote?.couponMessage && <p className="text-sm text-danger">{quote.couponMessage}</p>}
        <Link
          href="/checkout" aria-disabled={!quote?.ok || loading}
          className={`btn w-full ${!quote?.ok ? 'pointer-events-none opacity-40' : ''}`}
        >Checkout</Link>
      </aside>
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${muted ? 'text-muted' : ''}`}>
      <dt>{label}</dt><dd className="shrink-0">{value}</dd>
    </div>
  );
}
