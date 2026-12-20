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
    <section className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Wishlist</h1>
      <Suspense fallback={<p className="text-neutral-400">Loading…</p>}><Loader /></Suspense>
    </section>
  );
}
