import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getCollections, getProducts } from '@/lib/catalog';
import { ProductCard } from '../../product-card';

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
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">{col.title}</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {items.map(p => <ProductCard key={p.id} product={p} />)}
      </div>
    </>
  );
}

export default async function CollectionPage({ params }: PageProps<'/collections/[slug]'>) {
  const { slug } = await params;
  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <Suspense fallback={<p className="text-neutral-400">Loading…</p>}>
        <CollectionGrid slug={slug} />
      </Suspense>
    </section>
  );
}
