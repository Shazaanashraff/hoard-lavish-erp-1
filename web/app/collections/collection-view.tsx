'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { WebProduct } from '@/lib/types';
import { ProductCard } from '../product-card';

type Sort = 'featured' | 'low' | 'high';

/** Collection page from the board: big title, count, a sort and an in-stock switch, then a calm grid. */
export function CollectionView({ title, description, products }: { title: string; description: string; products: WebProduct[] }) {
  const [sort, setSort] = useState<Sort>('featured');
  const [inStock, setInStock] = useState(false);
  const shown = useMemo(() => {
    const list = inStock ? products.filter(p => p.totalStock > 0) : [...products];
    if (sort === 'low') list.sort((a, b) => a.minPrice - b.minPrice);
    if (sort === 'high') list.sort((a, b) => b.minPrice - a.minPrice);
    return list;
  }, [products, sort, inStock]);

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
          <label className="flex min-h-11 items-center gap-2 rounded-full border border-line2 bg-paper px-4 text-sm">
            <input type="checkbox" checked={inStock} onChange={e => setInStock(e.target.checked)} className="h-4 w-4" />In stock only
          </label>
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
      <section className="page-pad pb-24 md:pb-32">
        {shown.length === 0 ? (
          <p className="py-10 text-muted">Nothing here right now. <Link href="/collections" className="underline underline-offset-4">See everything</Link></p>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-3 md:gap-x-6 md:gap-y-10 xl:grid-cols-4">
            {shown.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        )}
      </section>
    </>
  );
}
