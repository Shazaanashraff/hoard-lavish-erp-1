'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useCart } from './cart';
import { BAG_LANDED } from './bag-motion';
import { useQuote } from './use-quote';
import { Garment } from './garment';
import { formatLKR } from '@/lib/money';

/** Ask the bag panel to open (the header Bag link does this; adding an item opens it after the item lands). */
export const OPEN_BAG = 'hl:open-bag';
export function openBag() { window.dispatchEvent(new CustomEvent(OPEN_BAG)); }

/**
 * The slide-in bag (decision E2): the item drops into the bag glyph, then this panel slides in from the right with the
 * lines, offer savings and the way to checkout. Prices come from the same server quote as the bag page. It never opens
 * on the bag or checkout pages, which already show the bag.
 */
export function BagPanel() {
  const cart = useCart();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onBagPage = path === '/bag' || path === '/checkout';

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const show = () => setOpen(true);
    const landed = () => { clearTimeout(t); t = setTimeout(show, 420); };
    window.addEventListener(OPEN_BAG, show);
    window.addEventListener(BAG_LANDED, landed);
    return () => { clearTimeout(t); window.removeEventListener(OPEN_BAG, show); window.removeEventListener(BAG_LANDED, landed); };
  }, []);

  useEffect(() => { setOpen(false); }, [path]);

  useEffect(() => {
    if (!open) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.documentElement.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [open]);

  const visible = open && !onBagPage;
  const { quote, error, loading } = useQuote(
    { lines: cart.lines, couponCode: '', giftCardCode: '', fulfilment: 'PICKUP', district: '', paymentMethod: 'COD' },
    visible && cart.ready,
  );
  const p = quote?.price;

  return (
    <div aria-hidden={!visible} className={`fixed inset-0 z-[80] transition-[visibility] ${visible ? '' : 'pointer-events-none invisible delay-500'}`}>
      <div onClick={() => setOpen(false)} className={`absolute inset-0 bg-ink/40 transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0'}`} />
      <aside
        role="dialog" aria-modal="true" aria-label="Your bag"
        className={`absolute inset-y-0 right-0 flex w-[min(440px,100vw)] flex-col bg-cream transition-[transform,box-shadow] duration-500 ease-[cubic-bezier(.2,.8,.2,1)] ${visible ? 'translate-x-0 shadow-[0_0_60px_-20px_rgba(20,16,10,.5)]' : 'translate-x-full shadow-none'}`}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4 md:px-7 md:py-5">
          <p className="font-display text-[22px] font-medium tracking-[-0.03em]">Your bag{cart.count ? ` (${cart.count})` : ''}</p>
          <button ref={closeRef} onClick={() => setOpen(false)} aria-label="Close the bag" className="-mr-2 grid h-11 w-11 place-items-center text-[22px] leading-none">×</button>
        </div>

        {cart.lines.length === 0 ? (
          <div className="grid flex-1 content-center justify-items-center gap-2 px-6 text-center">
            <p className="font-display text-[26px] font-medium tracking-[-0.04em]">Your bag is empty.</p>
            <Link href="/collections" className="btn mt-5">Start shopping</Link>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-line overflow-y-auto px-5 md:px-7">
              {(quote?.lines ?? cart.lines.map(l => ({ productId: l.productId, slug: '', title: 'Loading…', color: '', size: '', imageUrl: null, unitPrice: 0, quantity: l.quantity, available: 10, issue: null }))).map(l => (
                <li key={l.productId} className="flex gap-4 py-4">
                  <div className="aspect-[3/4] w-20 shrink-0 overflow-hidden bg-paper">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {l.imageUrl ? <img src={l.imageUrl} alt="" className="h-full w-full object-cover" /> : <Garment title={l.title} color={l.color} />}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex justify-between gap-3">
                      {l.slug ? <Link href={`/products/${l.slug}`} className="text-[15px] font-medium hover:underline">{l.title}</Link> : <span className="text-[15px] font-medium">{l.title}</span>}
                      <span className="shrink-0 text-sm">{l.unitPrice ? formatLKR(l.unitPrice * l.quantity) : ''}</span>
                    </div>
                    <p className="text-sm text-muted">{[l.color, l.size].filter(Boolean).join(' · ')}</p>
                    {l.issue === 'SOLD_OUT' && <p className="mt-1 text-sm text-danger">Sold out. Please remove it.</p>}
                    <div className="mt-auto flex items-center justify-between pt-2">
                      <div className="inline-flex h-10 items-center rounded-full border border-line2 bg-paper">
                        <button aria-label="Fewer" className="grid h-10 w-10 place-items-center disabled:opacity-30" onClick={() => cart.setQuantity(l.productId, Math.max(1, l.quantity - 1))} disabled={l.quantity <= 1}>−</button>
                        <span className="min-w-7 text-center text-sm" aria-live="polite">{l.quantity}</span>
                        <button aria-label="More" className="grid h-10 w-10 place-items-center disabled:opacity-30" onClick={() => cart.setQuantity(l.productId, l.quantity + 1)} disabled={l.quantity >= Math.min(10, l.available)}>+</button>
                      </div>
                      <button onClick={() => cart.remove(l.productId)} className="text-[13px] text-muted underline underline-offset-4">Remove</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-4 border-t border-line bg-paper px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-5 md:px-7" aria-live="polite">
              {error && <p className="text-sm text-danger">{error}</p>}
              <dl className="space-y-1.5 text-[15px]">
                {p && p.offerDiscount > 0 && (
                  <div className="flex justify-between gap-3 text-gold"><dt>Offers ({p.appliedOffers.map(o => o.name).join(', ')})</dt><dd className="shrink-0">− {formatLKR(p.offerDiscount)}</dd></div>
                )}
                <div className="flex justify-between gap-3 font-medium"><dt>Subtotal</dt><dd>{p ? formatLKR(p.itemsSubtotal - p.offerDiscount) : '…'}</dd></div>
                <div className="flex justify-between gap-3 text-sm text-muted"><dt>Delivery</dt><dd>Calculated at checkout</dd></div>
              </dl>
              <div className="grid grid-cols-2 gap-2">
                <Link href="/bag" className="btn-line w-full">View bag</Link>
                <Link href="/checkout" aria-disabled={!quote?.ok || loading} className={`btn w-full ${!quote?.ok ? 'pointer-events-none opacity-40' : ''}`}>Checkout</Link>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
