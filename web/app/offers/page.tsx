import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { getProducts, getSettings } from '@/lib/catalog';
import { loadLiveOffers } from '@/lib/store-data';
import { describeOffer } from '@/lib/offers-core';
import { isDbConfigured } from '@/lib/supabase-server';
import { ProductCard } from '../product-card';

export const metadata: Metadata = { title: 'Offers & bundles', description: 'Current offers and bundle deals at Hoard Lavish.' };

async function Offers() {
  if (!isDbConfigured()) return <p className="text-neutral-500">No offers right now.</p>;
  const [settings, products] = await Promise.all([getSettings(), getProducts()]);
  if (!settings.fulfilmentBranchId) return <p className="text-neutral-500">No offers right now.</p>;
  const { offers } = await loadLiveOffers(settings.fulfilmentBranchId);

  // An offer is shown only if it touches something that is actually on the website.
  const byVariant = new Map<string, (typeof products)[number]>();
  for (const p of products) for (const v of p.variants) byVariant.set(v.productId, p);
  const rows = offers
    .map(o => {
      const group = new Map<string, (typeof products)[number]>();
      for (const id of [...o.productIds, ...o.getProductIds]) { const p = byVariant.get(id); if (p) group.set(p.id, p); }
      return { offer: o, items: [...group.values()] };
    })
    .filter(r => r.items.length > 0)
    .sort((a, b) => b.offer.priority - a.offer.priority);

  if (rows.length === 0) return <p className="text-neutral-500">No offers right now. Check back soon.</p>;
  return (
    <div className="space-y-12">
      {rows.map(({ offer, items }) => (
        <section key={offer.id} aria-labelledby={`o-${offer.id}`}>
          <h2 id={`o-${offer.id}`} className="text-xl font-semibold">{offer.name}</h2>
          <p className="mt-1 text-sm text-neutral-600">{describeOffer(offer)}{offer.description ? ` · ${offer.description}` : ''} · ends {offer.endDate}</p>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">{items.map(p => <ProductCard key={p.id} product={p} />)}</div>
        </section>
      ))}
      <p className="text-sm text-neutral-500">Offers are applied automatically in your bag. <Link href="/bag" className="underline">View bag</Link></p>
    </div>
  );
}

export default function OffersPage() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Offers &amp; bundles</h1>
      <Suspense fallback={<p className="text-neutral-400">Loading…</p>}><Offers /></Suspense>
    </section>
  );
}
