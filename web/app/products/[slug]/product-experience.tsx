'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCart } from '@/components/cart';
import { flyToBag } from '@/components/bag-motion';
import { trackWithAttribution, track } from '@/components/track';
import { useWishlist } from '@/components/wishlist';
import { notifyBackInStockAction } from '@/app/actions/engage';
import { availabilityLabel } from '@/lib/catalog-core';
import { formatLKR } from '@/lib/money';
import { Garment, swatchFor } from '@/components/garment';
import { Icon } from '@/components/icons';
import type { WebProduct } from '@/lib/types';
import { displayDetails } from '@/lib/product-page-core';

export function ProductExperience({ product, lowStockThreshold }: { product: WebProduct; lowStockThreshold: number }) {
  const cart = useCart();
  const wish = useWishlist();
  const firstInStock = product.variants.find(v => v.stock > 0) ?? product.variants[0];
  // ?color=Mustard (from the Home outfits) opens that colour when it is in stock.
  const wanted = useSearchParams().get('color')?.toLowerCase();
  const wantedColor = product.colors.find(c => c.toLowerCase() === wanted && product.variants.some(v => v.color === c && v.stock > 0));
  const [color, setColor] = useState(product.colors.length ? (wantedColor ?? firstInStock.color) : '');
  const [size, setSize] = useState('');
  const [added, setAdded] = useState(false);
  const [mediaIndex, setMediaIndex] = useState(0);
  const viewed = useRef(false);

  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    trackWithAttribution({ t: 'product_view', groupId: product.id });
    const start = Date.now();
    const onHide = () => {
      if (document.visibilityState === 'hidden') track({ t: 'product_dwell', groupId: product.id, seconds: Math.min(1800, Math.round((Date.now() - start) / 1000)) });
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [product.id]);

  const sizesForColor = useMemo(
    () => product.sizes.map(s => ({ size: s, variant: product.variants.find(v => v.size === s && (!color || v.color === color)) })),
    [product, color],
  );
  const variant = product.variants.find(v => (!color || v.color === color) && (!product.sizes.length || v.size === size));
  const needSize = product.sizes.length > 0 && !size;

  const media = useMemo(() => {
    const forColor = product.media.filter(m => !m.color || m.color === color);
    return forColor.length ? forColor : product.media;
  }, [product.media, color]);
  const shown = media[Math.min(mediaIndex, Math.max(0, media.length - 1))];

  const price = variant?.price ?? product.minPrice;
  // A number the admin set in the POS shows even before a size is picked; otherwise the usual low-stock rule per size.
  const label = variant
    ? availabilityLabel(variant.stock, lowStockThreshold, product.urgencyLeft)
    : product.urgencyLeft !== null ? availabilityLabel(product.totalStock, lowStockThreshold, product.urgencyLeft) : null;
  const soldOut = variant ? variant.stock <= 0 : product.totalStock <= 0;
  const saved = product.compareAtPrice && product.compareAtPrice > price ? product.compareAtPrice : null;

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_500px] md:items-start md:gap-16">
      <div className="-mx-5 md:mx-0">
        <div className="relative aspect-[4/5] overflow-hidden md:rounded-lg">
          {shown?.kind === 'VIDEO' ? (
            <video
              key={shown.id} src={shown.url} poster={shown.posterUrl ?? undefined} controls playsInline muted preload="metadata"
              className="h-full w-full object-cover"
              onPlay={() => track({ t: 'video', groupId: product.id, seconds: 0, started: true })}
              onEnded={() => track({ t: 'video', groupId: product.id, seconds: 0, completed: true })}
            />
          ) : shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown.url} alt={shown.alt || product.title} className="h-full w-full object-cover" />
          ) : (
            <Garment title={product.title} color={color || product.colors[0]} size="40%" />
          )}
        </div>
        {media.length > 1 && (
          <ul className="mt-3 grid grid-cols-4 gap-3 px-5 md:grid-cols-5 md:px-0" aria-label="More views">
            {media.slice(0, 5).map((m, i) => (
              <li key={m.id}>
                <button
                  onClick={() => setMediaIndex(i)} aria-label={`View ${i + 1}${m.kind === 'VIDEO' ? ' (video)' : ''}`}
                  className={`block aspect-[4/5] w-full overflow-hidden rounded-[10px] bg-surf md:rounded-[14px] ${i === mediaIndex ? 'outline-2 outline-ink' : ''}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.kind === 'VIDEO' ? (m.posterUrl ?? '') : m.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-5 md:sticky md:top-28 md:gap-6">
        <div className="grid gap-2">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-[30px] leading-[1.05] tracking-[-0.045em] md:text-[40px]">{product.title}</h1>
            <button
              onClick={() => wish.toggle(product.id)} aria-pressed={wish.has(product.id)}
              aria-label={wish.has(product.id) ? 'Remove from wishlist' : 'Add to wishlist'}
              className="press -mr-2 grid h-11 w-11 shrink-0 place-items-center"
            ><Icon name="heart" size={22} stroke={1.5} fill={wish.has(product.id) ? 'currentColor' : 'none'} /></button>
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="font-display text-2xl font-medium">{formatLKR(price)}</span>
            {saved && <span className="text-sm text-muted line-through">{formatLKR(saved)}</span>}
          </div>
        </div>

        {product.colors.length > 0 && (
          <fieldset className="grid gap-2.5">
            <legend className="mb-2.5 text-sm font-medium">Colour: <span className="text-muted">{color}</span></legend>
            <div className="flex flex-wrap gap-2.5">
              {product.colors.map(c => {
                const anyStock = product.variants.some(v => v.color === c && v.stock > 0);
                return (
                  <button
                    key={c} aria-pressed={c === color} aria-label={`${c}${anyStock ? '' : ', sold out'}`} title={c}
                    onClick={() => { setColor(c); setSize(''); setMediaIndex(0); track({ t: 'color_click', groupId: product.id, color: c }); }}
                    className={`press h-10 w-10 rounded-full shadow-[inset_0_0_0_1px_rgba(27,31,39,.15)] ${c === color ? 'outline-2 outline-offset-2 outline-ink' : ''} ${anyStock ? '' : 'opacity-40'}`}
                    style={{ background: swatchFor(c) }}
                  />
                );
              })}
            </div>
          </fieldset>
        )}

        {product.sizes.length > 0 && (
          <fieldset className="grid gap-2.5">
            <legend className="mb-2.5 flex w-full items-center justify-between text-sm font-medium">
              <span>Size: <span className="text-muted">{size || 'Choose one'}</span></span>
              <Link href="/size-guide" className="py-3 text-[13px] font-medium underline underline-offset-4">Size chart and find my size</Link>
            </legend>
            <div className="grid grid-cols-5 gap-2">
              {sizesForColor.map(({ size: s, variant: v }) => {
                const out = !v || v.stock <= 0;
                return (
                  <button
                    key={s} aria-pressed={s === size} disabled={!v} aria-label={`${s}${out ? ', sold out' : ''}`}
                    onClick={() => { setSize(s); setAdded(false); track({ t: 'size_click', groupId: product.id, size: s }); }}
                    className={`press h-12 min-w-0 rounded-md border text-sm font-medium disabled:cursor-not-allowed disabled:opacity-30 ${s === size ? 'border-ink bg-ink text-cream' : 'border-line2 bg-paper'} ${out && s !== size ? 'text-muted/70 line-through' : ''}`}
                  >{s}</button>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="grid gap-3">
          {label && (!needSize || product.urgencyLeft !== null) && <p className={`text-sm font-medium ${soldOut ? 'text-muted' : 'text-gold'}`}>{label}</p>}
          {!soldOut || needSize ? (
            <button
              disabled={needSize || !variant}
              onClick={e => {
                if (!variant) return;
                flyToBag(e.currentTarget, { image: shown?.kind === 'IMAGE' ? shown.url : shown?.posterUrl, color: color ? swatchFor(color) : null });
                cart.add(variant.productId, 1);
                trackWithAttribution({ t: 'add_to_bag', groupId: product.id });
                setAdded(true);
              }}
              className="btn min-h-[58px] w-full disabled:opacity-40"
            >{needSize ? 'Choose a size' : 'Add to bag'}</button>
          ) : variant ? (
            <NotifyMe productId={variant.productId} />
          ) : null}
          {added && (
            <p role="status" className="fade-in text-sm">
              Added to your bag. <Link href="/bag" className="underline underline-offset-4">View bag</Link> · <Link href="/checkout" className="underline underline-offset-4">Checkout</Link>
            </p>
          )}
        </div>

        <div className="grid gap-3 text-sm">
          <p className="flex items-center gap-3"><Icon name="truck" />Island-wide delivery across Sri Lanka</p>
          <p className="flex items-center gap-3"><Icon name="store" />Free pick-up at the store, we text you when it is ready</p>
        </div>

        {(product.description || Object.keys(product.details).length > 0) && (
          <div className="border-y border-line">
            {product.description && (
              <details open className="group border-b border-line last:border-b-0">
                <summary className="flex h-14 cursor-pointer list-none items-center justify-between text-[15px] font-medium">Description<span aria-hidden className="transition-transform group-open:rotate-180">⌄</span></summary>
                <p className="whitespace-pre-line pb-5 text-sm leading-[22px] text-muted">{product.description}</p>
              </details>
            )}
            {displayDetails(product.details).length > 0 && (
              <details className="group">
                <summary className="flex h-14 cursor-pointer list-none items-center justify-between text-[15px] font-medium">Details and care<span aria-hidden className="transition-transform group-open:rotate-180">⌄</span></summary>
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 pb-5 text-sm">
                  {displayDetails(product.details).map(r => (
                    <div key={r.label} className="contents"><dt className="text-muted">{r.label}</dt><dd>{r.value}</dd></div>
                  ))}
                </dl>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function NotifyMe({ productId }: { productId: string }) {
  const [channel, setChannel] = useState<'EMAIL' | 'WHATSAPP'>('EMAIL');
  const [value, setValue] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3 rounded-md bg-surf p-[18px]"
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        const r = await notifyBackInStockAction(productId, value, channel);
        setMsg(r.ok ? { ok: true, text: r.message ?? 'Done.' } : { ok: false, text: r.error });
        setBusy(false);
      }}
    >
      <p className="text-[15px] font-medium">This one is sold out. Tell me when it’s back</p>
      <div className="flex gap-3 text-sm">
        {(['EMAIL', 'WHATSAPP'] as const).map(c => (
          <label key={c} className="flex items-center gap-1.5">
            <input type="radio" name="bis-channel" checked={channel === c} onChange={() => { setChannel(c); setValue(''); }} />
            {c === 'EMAIL' ? 'Email' : 'WhatsApp'}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          required value={value} onChange={e => setValue(e.target.value)} aria-label={channel === 'EMAIL' ? 'Email address' : 'WhatsApp number'}
          type={channel === 'EMAIL' ? 'email' : 'tel'} placeholder={channel === 'EMAIL' ? 'you@email.com' : '077 123 4567'}
          className="min-w-0 flex-1 min-h-[50px] border border-line2 px-4 text-[15px] outline-none focus:border-ink"
        />
        <button disabled={busy} className="btn disabled:opacity-50">Notify me</button>
      </div>
      {msg && <p role="status" className={`text-xs ${msg.ok ? 'text-muted' : 'text-danger'}`}>{msg.text}</p>}
    </form>
  );
}
