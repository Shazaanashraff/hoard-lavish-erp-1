import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getProducts } from '@/lib/catalog';
import { WishlistGrid } from './wishlist-grid';

export const metadata: Metadata = { title: 'Wishlist', robots: { index: false } };

async function Loader() {
  return <WishlistGrid products={await getProducts()} />;
}

export default function WishlistPage() {
  return (
    <section className="mx-auto max-w-[1440px] page-pad py-10 md:py-14">
      <h1 className="mb-8 md:mb-10 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Wishlist</h1>
      <Suspense fallback={<p className="text-muted/70">Loading…</p>}><Loader /></Suspense>
    </section>
  );
}
