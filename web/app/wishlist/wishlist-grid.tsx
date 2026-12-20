'use client';

import Link from 'next/link';
import { useWishlist } from '@/components/wishlist';
import type { WebProduct } from '@/lib/types';
import { ProductCard } from '../product-card';

export function WishlistGrid({ products }: { products: WebProduct[] }) {
  const { ids, ready } = useWishlist();
  if (!ready) return <p className="text-neutral-400">Loading…</p>;
  const hearted = ids.map(id => products.find(p => p.id === id)).filter((p): p is WebProduct => !!p);
  if (hearted.length === 0) {
    return <p className="text-neutral-600">Nothing saved yet. Tap the ♡ on a product to keep it here. <Link href="/" className="underline">Browse the shop</Link></p>;
  }
  return <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{hearted.map(p => <ProductCard key={p.id} product={p} />)}</div>;
}
