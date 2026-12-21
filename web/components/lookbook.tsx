'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCart } from './cart';
import { flyToBag } from './bag-motion';
import { Icon, Arrow } from './icons';
import { OutfitFigure, PantArt } from './outfit-figure';
import { swatchFor } from './garment';
import { trackWithAttribution } from './track';
import { formatLKR } from '@/lib/money';
import type { LookItem, Outfit } from '@/lib/outfits-core';

/**
 * Home "Outfits": an editorial lookbook. Small standing figures numbered 01, 02, 03 on the page itself (no cards, no
 * boxes), then one larger feature figure beside a short brand note. Clicking any figure opens that outfit with its
 * shirt and pant, so both can go in the bag together.
 */
export function Lookbook({ outfits }: { outfits: Outfit[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const small = outfits.filter(o => !o.feature);
  const feature = outfits.find(o => o.feature);
  const open = outfits.find(o => o.id === openId) ?? null;
  const returnTo = useRef<HTMLElement | null>(null);

  const show = (o: Outfit, el: HTMLElement) => { returnTo.current = el; setOpenId(o.id); };
  const hide = useCallback(() => { setOpenId(null); returnTo.current?.focus({ preventScroll: true }); }, []);

  return (
    <section aria-labelledby="outfits-h" className="page-pad pb-24 pt-20 md:pb-40 md:pt-32">
      <h2 id="outfits-h" className="sr-only">Outfits</h2>
      <div className="grid gap-16 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-0">
        {/* small figures */}
        <div className="relative md:border-r md:border-line2 md:pr-10">
          <p className="mono mb-10 md:mb-14">New collection</p>
          <ol className="grid grid-cols-3 gap-x-2 gap-y-12 md:gap-x-8 md:gap-y-20">
            {small.map((o, i) => (
              <li key={o.id} className="fig-in" style={{ ['--i' as string]: i % 3 }}>
                <FigureButton outfit={o} onOpen={show} />
              </li>
            ))}
          </ol>
        </div>
        {/* feature */}
        {feature && (
          <div className="relative grid content-start gap-10 md:pl-10 lg:pl-14">
            <div className="fig-in order-2">
              <FigureButton outfit={feature} onOpen={show} big />
            </div>
            <div className="order-1 grid max-w-[420px] content-start gap-5">
              <p className="mono">The edit</p>
              <h3 className="font-display text-[30px] font-medium leading-[1.05] tracking-[-0.04em] md:text-[34px]">Dressed from one rail</h3>
              <p className="text-[15px] leading-6 text-muted">
                Shirt and pant chosen together, in colours that sit well in the heat. Pick an outfit, choose your sizes, and take both home in one go.
              </p>
              <div>
                <button type="button" onClick={e => show(feature, e.currentTarget)} className="btn-line btn-sm">View outfit {feature.no}<Arrow /></button>
              </div>
            </div>
          </div>
        )}
      </div>
      {open && <OutfitPanel key={open.id} outfit={open} onClose={hide} />}
    </section>
  );
}

function FigureButton({ outfit, onOpen, big = false }: { outfit: Outfit; onOpen: (o: Outfit, el: HTMLElement) => void; big?: boolean }) {
  return (
    <button
      type="button" onClick={e => onOpen(outfit, e.currentTarget)} aria-haspopup="dialog"
      aria-label={`Outfit ${outfit.no}: ${outfit.name}. See the shirt and pant`}
      className="group mx-auto grid w-full justify-items-center gap-4 text-left"
      style={{ maxWidth: big ? 'min(100%, 420px)' : 'min(100%, 168px)' }}
    >
      <span className="relative block w-full transition-transform duration-500 ease-out will-change-transform group-hover:-translate-y-1.5 group-focus-visible:-translate-y-1.5">
        <OutfitFigure outfit={outfit} />
        {big && <WornTags outfit={outfit} />}
      </span>
      <span className="grid justify-items-center gap-1 text-center">
        <span className="mono tabular-nums">{outfit.no}</span>
        {big && <span className="text-[13px] leading-4 text-muted">{outfit.name}</span>}
      </span>
    </button>
  );
}

/**
 * "What he is wearing": two thin leader lines from the model to a small label each (the shirt on the right of the
 * chest, the pant on the left of the thigh). Pure decoration on top of the figure's button: the whole figure is the
 * link, so the labels are not links themselves. The lines draw in as the figure scrolls into view.
 */
function WornTags({ outfit }: { outfit: Outfit }) {
  // dot = where the piece is on the figure (% of the figure box); chip = where the label sits; both in % of the box
  const tags = [
    { key: 'shirt', label: 'Shirt', item: outfit.shirt, color: outfit.shirt.color, dot: [66, 33], chip: { top: 13, right: 0 }, end: [73, 17] },
    { key: 'pant', label: 'Pant', item: outfit.pant, color: outfit.pant.color, dot: [40, 66], chip: { top: 80, left: 0 }, end: [27, 83] },
  ];
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        {tags.map(t => (
          <g key={t.key} className="tag-line">
            {/* a light halo under the dark line so it reads on dark cloth too */}
            <line x1={t.dot[0]} y1={t.dot[1]} x2={t.end[0]} y2={t.end[1]} stroke="#F4F0E9" strokeOpacity=".85" strokeWidth="3.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <line x1={t.dot[0]} y1={t.dot[1]} x2={t.end[0]} y2={t.end[1]} stroke="#151412" strokeOpacity=".75" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          </g>
        ))}
      </svg>
      {tags.map(t => (
        <span key={t.key}>
          <span className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cream bg-ink shadow-[0_0_0_3px_rgba(21,20,18,.14)]" style={{ left: `${t.dot[0]}%`, top: `${t.dot[1]}%` }} />
          <span
            className="tag-text absolute grid w-[116px] gap-px rounded-xl border border-line bg-paper/95 px-2.5 py-2 text-left shadow-[0_10px_24px_-14px_rgba(20,16,10,.45)]"
            style={{ ...(t.chip.top !== undefined ? { top: `${t.chip.top}%` } : {}), ...('right' in t.chip ? { right: `${t.chip.right}%` } : { left: `${t.chip.left}%` }), transform: 'translateY(-50%)' }}
          >
            <span className="mono !text-[10px] !leading-3 text-muted">{t.label}</span>
            <span className="line-clamp-2 text-[12px] font-medium leading-[15px] text-ink">{t.item.title}</span>
            <span className="text-[11px] leading-4 text-muted">{t.color} · {formatLKR(t.item.minPrice)}</span>
          </span>
        </span>
      ))}
    </span>
  );
}

// ---------- outfit panel

interface Pick { color: string; size: string }

function OutfitPanel({ outfit, onClose }: { outfit: Outfit; onClose: () => void }) {
  const cart = useCart();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [shirt, setShirt] = useState<Pick>({ color: outfit.shirt.color, size: '' });
  const [pant, setPant] = useState<Pick>({ color: outfit.pant.color, size: '' });
  const [added, setAdded] = useState<'shirt' | 'pant' | 'both' | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { html.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const variantOf = (it: LookItem, p: Pick) => it.variants.find(v => v.color === p.color && (!it.sizes.length || v.size === p.size));
  const sv = variantOf(outfit.shirt, shirt);
  const pv = variantOf(outfit.pant, pant);
  const from = (it: LookItem, p: Pick) => it.variants.find(v => v.color === p.color)?.price ?? it.minPrice;
  const total = (sv?.price ?? from(outfit.shirt, shirt)) + (pv?.price ?? from(outfit.pant, pant));
  const canShirt = !!sv && sv.stock > 0;
  const canPant = !!pv && pv.stock > 0;

  const addOne = (which: 'shirt' | 'pant') => {
    const v = which === 'shirt' ? sv : pv;
    const it = which === 'shirt' ? outfit.shirt : outfit.pant;
    if (!v || v.stock <= 0) return false;
    cart.add(v.productId, 1);
    trackWithAttribution({ t: 'add_to_bag', groupId: it.groupId });
    return true;
  };

  const need = !canShirt && !canPant ? 'Choose both sizes' : !canShirt ? 'Choose a shirt size' : !canPant ? 'Choose a pant size' : null;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Outfit ${outfit.no}`}>
      <button type="button" aria-label="Close outfit" tabIndex={-1} onClick={onClose} className="fade-in absolute inset-0 bg-ink/45" />
      <div className="panel-in absolute inset-y-0 right-0 flex w-full max-w-[560px] flex-col bg-cream shadow-[-30px_0_60px_rgba(21,20,18,.18)]">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5 md:px-8">
          <p className="mono">Outfit <span className="tabular-nums">{outfit.no}</span> · {outfit.name}</p>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full hover:bg-surf"><Icon name="close" size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-6 md:px-8">
          <div className="mx-auto mt-5 aspect-[860/2600] h-[30svh] max-h-[320px] min-h-[200px]"><OutfitFigure outfit={{ ...outfit, shirt: { ...outfit.shirt, color: shirt.color } }} priority /></div>

          <div className="mt-8 grid gap-8">
            <PieceRow label="Shirt" item={outfit.shirt} pick={shirt} setPick={p => { setShirt(p); setAdded(null); }} art={
              // eslint-disable-next-line @next/next/no-img-element
              <img src={outfit.shirtPhoto} alt="" className="h-full w-full object-contain" />
            } />
            <PieceRow label="Pant" item={outfit.pant} pick={pant} setPick={p => { setPant(p); setAdded(null); }} art={
              <svg viewBox="200 1150 460 1430" aria-hidden className="h-full w-full"><PantArt color={pant.color} uid={`p${outfit.id}`} /></svg>
            } />
          </div>
        </div>

        <div className="grid gap-3 border-t border-line bg-cream px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4 md:px-8">
          <div className="flex items-baseline justify-between">
            <span className="text-[15px] text-muted">Outfit total</span>
            <span className="font-display text-[24px] font-medium tracking-[-0.03em]">{formatLKR(total)}</span>
          </div>
          {added ? (
            <div className="grid gap-2 sm:grid-cols-2" role="status">
              <Link href="/bag" className="btn w-full">View bag<Arrow /></Link>
              <button type="button" onClick={onClose} className="btn-line w-full">Keep looking</button>
            </div>
          ) : (
            <button
              type="button" disabled={!!need}
              onClick={e => {
                const a = addOne('shirt'); const b = addOne('pant');
                if (a && b) {
                  setAdded('both');
                  flyToBag(e.currentTarget, { image: outfit.shirtPhoto });
                  flyToBag(e.currentTarget, { color: swatchFor(pant.color), delay: 160 });
                }
              }}
              className="btn w-full"
            >{need ?? 'Buy complete outfit'}</button>
          )}
          {added && <p className="-mt-1 text-center text-[13px] text-muted">Added {added === 'both' ? 'the shirt and the pant' : `the ${added}`} to your bag.</p>}
        </div>
      </div>
    </div>
  );
}

function PieceRow({ label, item, pick, setPick, art }: {
  label: string; item: LookItem; pick: Pick; setPick: (p: Pick) => void; art: React.ReactNode;
}) {
  const sizes = useMemo(() => item.sizes.map(s => ({ s, v: item.variants.find(v => v.color === pick.color && v.size === s) })), [item, pick.color]);
  const price = item.variants.find(v => v.color === pick.color)?.price ?? item.minPrice;
  const page = `/products/${item.slug}?color=${encodeURIComponent(pick.color)}`;
  const inStockColors = new Set(item.variants.filter(v => v.stock > 0).map(v => v.color));
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-4 md:grid-cols-[120px_minmax(0,1fr)] md:gap-6">
      <div className="aspect-[3/4] overflow-hidden bg-surf p-2" aria-hidden>{art}</div>
      <div className="grid content-start gap-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <div className="grid gap-0.5">
            <span className="mono">{label}</span>
            <Link href={page} className="text-[16px] font-medium leading-5 hover:underline">{item.title}</Link>
          </div>
          <span className="whitespace-nowrap text-[15px] text-muted">{formatLKR(price)}</span>
        </div>
        {item.colors.length > 1 && (
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={`${label} colour`}>
            {item.colors.filter(c => inStockColors.has(c)).map(c => (
              <button
                key={c} type="button" role="radio" aria-checked={pick.color === c} aria-label={c} title={c}
                onClick={() => setPick({ color: c, size: '' })}
                className={`h-7 w-7 rounded-full border-2 p-[2px] ${pick.color === c ? 'border-ink' : 'border-transparent'}`}
              ><span className="block h-full w-full rounded-full shadow-[inset_0_0_0_1px_rgba(27,31,39,.18)]" style={{ background: swatchFor(c) }} /></button>
            ))}
            <span className="ml-1 text-[13px] text-muted">{pick.color}</span>
          </div>
        )}
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`${label} size`}>
          {sizes.map(({ s, v }) => {
            const off = !v || v.stock <= 0;
            return (
              <button
                key={s} type="button" role="radio" aria-checked={pick.size === s} disabled={off}
                onClick={() => setPick({ ...pick, size: s })}
                className={`min-h-11 min-w-12 rounded-full border px-3.5 text-[14px] ${pick.size === s ? 'border-ink bg-ink text-cream' : 'border-line2'} ${off ? 'text-muted/50 line-through' : ''}`}
              >{s}</button>
            );
          })}
        </div>
        <Link href={page} className="mono inline-flex w-fit items-center gap-2 border-b border-ink py-1.5 hover:opacity-70">View the {label.toLowerCase()} page<Arrow /></Link>
      </div>
    </div>
  );
}

