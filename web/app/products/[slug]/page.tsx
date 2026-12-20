import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getProductBySlug, getProducts, getSettings } from '@/lib/catalog';
import { ProductExperience } from './product-experience';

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
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hoardlavish.com';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.description || undefined,
    image: product.media.filter(m => m.kind === 'IMAGE').map(m => m.url),
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'LKR',
      lowPrice: product.minPrice,
      highPrice: product.maxPrice,
      availability: product.totalStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: `${site}/products/${product.slug}`,
    },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <ProductExperience product={product} lowStockThreshold={settings.lowStockThreshold} />
    </>
  );
}

export default async function ProductPage({ params }: PageProps<'/products/[slug]'>) {
  const { slug } = await params;
  return (
    <section className="mx-auto max-w-[1440px] page-pad pb-20 pt-2 md:pb-24 md:pt-4">
      <Suspense fallback={<p className="text-muted/70">Loading…</p>}>
        <ProductDetail slug={slug} />
      </Suspense>
    </section>
  );
}
