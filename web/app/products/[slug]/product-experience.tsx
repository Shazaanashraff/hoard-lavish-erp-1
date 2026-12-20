'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCart } from '@/components/cart';
import { trackWithAttribution, track } from '@/components/track';
import { useWishlist } from '@/components/wishlist';
import { notifyBackInStockAction } from '@/app/actions/engage';
import { stockLabel } from '@/lib/catalog-core';
import { formatLKR } from '@/lib/money';
import type { WebProduct } from '@/lib/types';

export function ProductExperience({ product, lowStockThreshold }: { product: WebProduct; lowStockThreshold: number }) {
  const cart = useCart();
  const wish = useWishlist();
  const firstInStock = product.variants.find(v => v.stock > 0) ?? product.variants[0];
  const [color, setColor] = useState(product.colors.length ? firstInStock.color : '');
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
  const label = variant ? stockLabel(variant.stock, lowStockThreshold) : null;
  const soldOut = variant ? variant.stock <= 0 : product.totalStock <= 0;
  const saved = product.compareAtPrice && product.compareAtPrice > price ? product.compareAtPrice : null;

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div>
        <div className="aspect-[3/4] overflow-hidden bg-neutral-100">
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
            <div className="flex h-full items-center justify-center text-sm text-neutral-400">Photo coming soon</div>
          )}
        </div>
        {media.length > 1 && (
          <ul className="mt-2 grid grid-cols-5 gap-2" aria-label="More views">
            {media.slice(0, 5).map((m, i) => (
              <li key={m.id}>
                <button
                  onClick={() => setMediaIndex(i)} aria-label={`View ${i + 1}${m.kind === 'VIDEO' ? ' (video)' : ''}`}
                  className={`block aspect-square w-full overflow-hidden border ${i === mediaIndex ? 'border-neutral-900' : 'border-transparent'} bg-neutral-100`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.kind === 'VIDEO' ? (m.posterUrl ?? '') : m.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold">{product.title}</h1>
          <button
            onClick={() => wish.toggle(product.id)} aria-pressed={wish.has(product.id)}
            aria-label={wish.has(product.id) ? 'Remove from wishlist' : 'Add to wishlist'}
            className="mt-1 text-xl leading-none"
          >{wish.has(product.id) ? '♥' : '♡'}</button>
        </div>
        <p className="mt-2 text-lg">
          {formatLKR(price)} {saved && <span className="ml-2 text-sm text-neutral-400 line-through">{formatLKR(saved)}</span>}
        </p>

        {product.colors.length > 0 && (
          <fieldset className="mt-6">
            <legend className="text-sm font-medium">Colour: <span className="font-normal text-neutral-600">{color}</span></legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {product.colors.map(c => {
                const anyStock = product.variants.some(v => v.color === c && v.stock > 0);
                return (
                  <button
                    key={c} aria-pressed={c === color}
                    onClick={() => { setColor(c); setSize(''); setMediaIndex(0); track({ t: 'color_click', groupId: product.id, color: c }); }}
                    className={`border px-3 py-1.5 text-sm ${c === color ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300'} ${anyStock ? '' : 'opacity-50'}`}
                  >{c}</button>
                );
              })}
            </div>
          </fieldset>
        )}

        {product.sizes.length > 0 && (
          <fieldset className="mt-6">
            <legend className="flex w-full items-center justify-between text-sm font-medium">
              <span>Size{size ? `: ${size}` : ''}</span>
              <Link href="/size-guide" className="font-normal text-neutral-600 underline">Size guide &amp; find my size</Link>
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {sizesForColor.map(({ size: s, variant: v }) => {
                const out = !v || v.stock <= 0;
                return (
                  <button
                    key={s} aria-pressed={s === size} disabled={!v}
                    onClick={() => { setSize(s); setAdded(false); track({ t: 'size_click', groupId: product.id, size: s }); }}
                    className={`min-w-12 border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-30 ${s === size ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300'} ${out && s !== size ? 'text-neutral-400 line-through' : ''}`}
                  >{s}</button>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="mt-6 space-y-3">
          {label && !needSize && <p className={`text-sm ${soldOut ? 'text-neutral-500' : 'text-amber-700'}`}>{label}</p>}
          {!soldOut || needSize ? (
            <button
              disabled={needSize || !variant}
              onClick={() => {
                if (!variant) return;
                cart.add(variant.productId, 1);
                trackWithAttribution({ t: 'add_to_bag', groupId: product.id });
                setAdded(true);
              }}
              className="w-full bg-neutral-900 px-6 py-3 text-sm font-medium tracking-wide text-white disabled:bg-neutral-300"
            >{needSize ? 'Choose a size' : 'Add to bag'}</button>
          ) : variant ? (
            <NotifyMe productId={variant.productId} />
          ) : null}
          {added && (
            <p role="status" className="text-sm text-neutral-700">
              Added to your bag. <Link href="/bag" className="underline">View bag</Link> · <Link href="/checkout" className="underline">Checkout</Link>
            </p>
          )}
        </div>

        {product.description && <p className="mt-8 whitespace-pre-line text-neutral-600">{product.description}</p>}
        {Object.keys(product.details).length > 0 && (
          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {Object.entries(product.details).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-neutral-500">{k}</dt><dd>{String(v)}</dd></div>
            ))}
          </dl>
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
      className="space-y-2 border border-neutral-200 p-3"
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        const r = await notifyBackInStockAction(productId, value, channel);
        setMsg(r.ok ? { ok: true, text: r.message ?? 'Done.' } : { ok: false, text: r.error });
        setBusy(false);
      }}
    >
      <p className="text-sm font-medium">Sold out. Tell me when it’s back</p>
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
          className="min-w-0 flex-1 border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900"
        />
        <button disabled={busy} className="bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50">Notify me</button>
      </div>
      {msg && <p role="status" className={`text-xs ${msg.ok ? 'text-neutral-600' : 'text-red-600'}`}>{msg.text}</p>}
    </form>
  );
}
