import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { getProducts, getSettings } from '@/lib/catalog';
import { loadLiveOffers } from '@/lib/store-data';
import { describeOffer, type Offer } from '@/lib/offers-core';
import { DEMO_OFFER_RULES, isDemo } from '@/lib/demo-catalog';
import { isDbConfigured } from '@/lib/supabase-server';
import { ProductCard } from '../product-card';

export const metadata: Metadata = { title: 'Offers & bundles', description: 'Current offers and bundle deals at Hoard Lavish.' };

async function Offers() {
  let offers: Offer[];
  const products = await getProducts();
  if (isDemo()) offers = DEMO_OFFER_RULES;
  else {
    if (!isDbConfigured()) return <p className="text-muted">No offers right now.</p>;
    const settings = await getSettings();
    if (!settings.fulfilmentBranchId) return <p className="text-muted">No offers right now.</p>;
    ({ offers } = await loadLiveOffers(settings.fulfilmentBranchId));
  }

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

  if (rows.length === 0) return <p className="text-muted">No offers right now. Check back soon.</p>;
  return (
    <div className="space-y-12">
      {rows.map(({ offer, items }) => (
        <section key={offer.id} aria-labelledby={`o-${offer.id}`}>
          <h2 id={`o-${offer.id}`} className="text-[24px] md:text-[32px]">{offer.name}</h2>
          <p className="mt-1 text-sm text-muted">{describeOffer(offer)}{offer.description ? ` · ${offer.description}` : ''}{offer.endDate ? ` · ends ${offer.endDate}` : ''}</p>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">{items.map(p => <ProductCard key={p.id} product={p} />)}</div>
        </section>
      ))}
      <p className="text-sm text-muted">Offers are applied automatically in your bag. <Link href="/bag" className="underline">View bag</Link></p>
    </div>
  );
}

export default function OffersPage() {
  return (
    <section className="mx-auto max-w-[1440px] page-pad py-10 md:py-14">
      <h1 className="mb-8 md:mb-10 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Offers &amp; bundles</h1>
      <Suspense fallback={<p className="text-muted/70">Loading…</p>}><Offers /></Suspense>
    </section>
  );
}
