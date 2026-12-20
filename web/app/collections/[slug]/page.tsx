import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getCollections, getProducts } from '@/lib/catalog';
import { CollectionView } from '../collection-view';

export async function generateStaticParams() {
  const cols = await getCollections();
  return cols.length ? cols.map(c => ({ slug: c.slug })) : [{ slug: '_' }];
}

async function CollectionGrid({ slug }: { slug: string }) {
  const [collections, products] = await Promise.all([getCollections(), getProducts()]);
  const col = collections.find(c => c.slug === slug);
  if (!col) notFound();
  const byId = new Map(products.map(p => [p.id, p]));
  const items = col.productIds.map(id => byId.get(id)).filter(p => p !== undefined);
  return <CollectionView title={col.title} description={col.description} products={items} />;
}

export default async function CollectionPage({ params }: PageProps<'/collections/[slug]'>) {
  const { slug } = await params;
  return (
    <Suspense fallback={<p className="page-pad py-14 text-muted">Loading…</p>}>
      <CollectionGrid slug={slug} />
    </Suspense>
  );
}
