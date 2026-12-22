'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { WebProduct } from '@/lib/types';
import { NO_FILTERS, activeCount, applyFilters, filterOptions, type Filters } from '@/lib/filter-core';
import { swatchFor } from '@/components/garment';
import { ProductCard } from '../product-card';

type Sort = 'featured' | 'low' | 'high';

/** Collection page from the board: big title, count, filters (size, colour, price, in stock) and a sort, then a calm grid. */
export function CollectionView({ title, description, products }: { title: string; description: string; products: WebProduct[] }) {
  const [sort, setSort] = useState<Sort>('featured');
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const [panel, setPanel] = useState(false);
  const opts = useMemo(() => filterOptions(products), [products]);
  const n = activeCount(f);
  const toggle = (key: 'sizes' | 'colors' | 'bands', v: string) =>
    setF(cur => ({ ...cur, [key]: cur[key].includes(v) ? cur[key].filter(x => x !== v) : [...cur[key], v] }));
  const shown = useMemo(() => {
    const list = applyFilters(products, f);
    if (sort === 'low') list.sort((a, b) => a.minPrice - b.minPrice);
    if (sort === 'high') list.sort((a, b) => b.minPrice - a.minPrice);
    return list;
  }, [products, sort, f]);

  return (
    <>
      <section className="page-pad flex flex-col gap-5 pb-6 pt-6 md:flex-row md:items-end md:justify-between md:pb-8 md:pt-10">
        <div className="grid gap-2">
          <p className="text-[13px] leading-[18px] text-muted"><Link href="/" className="hover:text-ink">Home</Link> / {title}</p>
          <h1 className="text-[34px] leading-none tracking-[-0.045em] md:text-[56px]">{title}</h1>
          <p className="text-sm text-muted md:text-[15px]">
            {products.length} {products.length === 1 ? 'piece' : 'pieces'}{description ? ` · ${description}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 md:gap-4">
          <button onClick={() => setPanel(v => !v)} aria-expanded={panel} aria-controls="filters"
            className={`flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm ${n ? 'border-ink bg-ink text-cream' : 'border-line2 bg-paper'}`}>
            Filter{n ? ` (${n})` : ''}
          </button>
          <label className="flex items-center gap-2 text-sm font-medium">
            Sort
            <select value={sort} onChange={e => setSort(e.target.value as Sort)} className="h-11 rounded-full! border border-line2 px-4 text-sm">
              <option value="featured">Featured</option>
              <option value="low">Price, low to high</option>
              <option value="high">Price, high to low</option>
            </select>
          </label>
        </div>
      </section>
      {panel && (
        <section id="filters" aria-label="Filters" className="page-pad pb-6 md:pb-8">
          <div className="grid gap-6 border-y border-line2 py-5 md:grid-cols-[auto_auto_auto_1fr] md:gap-12">
            {opts.sizes.length > 0 && (
              <fieldset><legend className="mb-2 text-sm text-muted">Size</legend>
                <div className="flex flex-wrap gap-2">{opts.sizes.map(s => (
                  <button key={s} aria-pressed={f.sizes.includes(s)} onClick={() => toggle('sizes', s)}
                    className={`h-10 min-w-12 rounded-[6px] border px-3 text-sm ${f.sizes.includes(s) ? 'border-ink bg-ink text-cream' : 'border-line2 bg-paper'}`}>{s}</button>
                ))}</div>
              </fieldset>
            )}
            {opts.colors.length > 1 && (
              <fieldset><legend className="mb-2 text-sm text-muted">Colour</legend>
                <div className="flex max-w-[360px] flex-wrap gap-2">{opts.colors.map(c => (
                  <button key={c} aria-pressed={f.colors.includes(c)} onClick={() => toggle('colors', c)} title={c} aria-label={c}
                    className={`grid h-10 w-10 place-items-center rounded-full border ${f.colors.includes(c) ? 'border-ink' : 'border-transparent'}`}>
                    <span className="h-7 w-7 rounded-full border border-ink/10" style={{ background: swatchFor(c) }} />
                  </button>
                ))}</div>
              </fieldset>
            )}
            {opts.bands.length > 1 && (
              <fieldset><legend className="mb-2 text-sm text-muted">Price</legend>
                <div className="flex flex-wrap gap-2">{opts.bands.map(b => (
                  <button key={b.id} aria-pressed={f.bands.includes(b.id)} onClick={() => toggle('bands', b.id)}
                    className={`h-10 rounded-full border px-4 text-sm ${f.bands.includes(b.id) ? 'border-ink bg-ink text-cream' : 'border-line2 bg-paper'}`}>{b.label}</button>
                ))}</div>
              </fieldset>
            )}
            <div className="flex flex-wrap items-end justify-between gap-3 md:justify-end">
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={f.inStock} onChange={e => setF(cur => ({ ...cur, inStock: e.target.checked }))} className="h-4 w-4" />In stock only
              </label>
              {n > 0 && <button onClick={() => setF(NO_FILTERS)} className="text-sm underline underline-offset-4">Clear all</button>}
            </div>
          </div>
          <p className="mt-3 text-sm text-muted" aria-live="polite">{shown.length} of {products.length} shown</p>
        </section>
      )}
      <section className="page-pad pb-24 md:pb-32">
        {shown.length === 0 ? (
          <p className="py-10 text-muted">{n ? <>Nothing matches these filters. <button onClick={() => setF(NO_FILTERS)} className="underline underline-offset-4">Clear filters</button></> : <>Nothing here right now. <Link href="/collections" className="underline underline-offset-4">See everything</Link></>}</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 md:gap-x-6 md:gap-y-10 xl:grid-cols-4">
            {shown.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </section>
    </>
  );
}
