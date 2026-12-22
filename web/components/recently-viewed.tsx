'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Garment } from './garment';

/** One product as remembered in this browser: just enough to draw a small tile. Prices can be out of date, so none is kept. */
export interface Seen { slug: string; title: string; image: string | null; color: string }

const KEY = 'hl_recent_v1';
const MAX = 8;

function read(): Seen[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(x => typeof x?.slug === 'string' && typeof x?.title === 'string').slice(0, MAX) : [];
  } catch { return []; }
}

/**
 * "Recently viewed" (decision E14): remembers the product pages opened in this browser and shows the last four others
 * under "You may also like". Nothing leaves the browser.
 */
export function RecentlyViewed({ current }: { current: Seen }) {
  const [items, setItems] = useState<Seen[]>([]);
  useEffect(() => {
    const before = read().filter(x => x.slug !== current.slug);
    setItems(before.slice(0, 4));
    try { localStorage.setItem(KEY, JSON.stringify([current, ...before].slice(0, MAX))); } catch { /* private mode */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.slug]);
  if (items.length === 0) return null;
  return (
    <div className="mt-16 grid gap-5 md:mt-24 md:gap-8">
      <h2 className="text-[24px] leading-[1.1] md:text-[34px]">Recently viewed</h2>
      <div className="grid grid-cols-4 gap-3 md:grid-cols-8 md:gap-6">
        {items.map(p => (
          <Link key={p.slug} href={`/products/${p.slug}`} className="press group grid gap-2 text-ink">
            <div className="aspect-[3/4] overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.image ? <img src={p.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Garment title={p.title} color={p.color} />}
            </div>
            <span className="text-[12px] leading-4 md:text-[13px]">{p.title}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
