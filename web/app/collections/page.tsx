import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getProducts } from '@/lib/catalog';
import { CollectionView } from './collection-view';

export const metadata: Metadata = { title: 'Shop all' };

async function All() {
  const products = await getProducts();
  return <CollectionView title="Shop all" description="Everything on the website right now." products={products} />;
}

export default function ShopAllPage() {
  return (
    <Suspense fallback={<p className="page-pad py-14 text-muted">Loading…</p>}>
      <All />
    </Suspense>
  );
}
