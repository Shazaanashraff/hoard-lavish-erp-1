import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getProductBySlug, getProducts, getSettings } from '@/lib/catalog';
import { stockLabel } from '@/lib/catalog-core';
import { formatLKR } from '@/lib/money';

export async function generateStaticParams() {
  const products = await getProducts();
  // Cache Components needs at least one param to validate the route at build time.
  return products.length ? products.map(p => ({ slug: p.slug })) : [{ slug: '_' }];
}

export async function generateMetadata({ params }: PageProps<'/products/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProductBySlug(slug);
  return p ? { title: p.title, description: p.description || undefined } : {};
}

async function ProductDetail({ slug }: { slug: string }) {
  const [product, settings] = await Promise.all([getProductBySlug(slug), getSettings()]);
  if (!product) notFound();
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="aspect-[3/4] bg-neutral-100" aria-label="Product media (video + 4 images, design pending)" />
      <div>
        <h1 className="text-2xl font-semibold">{product.title}</h1>
        <p className="mt-2 text-lg">
          {product.minPrice === product.maxPrice ? formatLKR(product.minPrice) : `${formatLKR(product.minPrice)} – ${formatLKR(product.maxPrice)}`}
        </p>
        {product.description && <p className="mt-4 text-neutral-600">{product.description}</p>}
        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="text-left text-neutral-500"><th className="py-1">Colour</th><th>Size</th><th>Price</th><th>Stock</th></tr>
          </thead>
          <tbody>
            {product.variants.map(v => (
              <tr key={v.productId} className="border-t border-neutral-100">
                <td className="py-1">{v.color || '—'}</td>
                <td>{v.size || '—'}</td>
                <td>{formatLKR(v.price)}</td>
                <td>{stockLabel(v.stock, settings.lowStockThreshold) ?? 'In stock'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default async function ProductPage({ params }: PageProps<'/products/[slug]'>) {
  const { slug } = await params;
  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <Suspense fallback={<p className="text-neutral-400">Loading…</p>}>
        <ProductDetail slug={slug} />
      </Suspense>
    </section>
  );
}
