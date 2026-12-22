import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getProductBySlug, getProducts, getSettings } from '@/lib/catalog';
import { ProductExperience } from './product-experience';
import { RecentlyViewed } from '@/components/recently-viewed';
import { ProductCard } from '../../product-card';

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
      <MoreLikeThis current={product.id} />
      <RecentlyViewed current={{
        slug: product.slug, title: product.title, color: product.colors[0] ?? '',
        image: product.media.find(m => m.kind === 'IMAGE')?.url ?? null,
      }} />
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

/** "You may also like": in-stock pieces from the same section, newest first. */
async function MoreLikeThis({ current }: { current: string }) {
  const all = await getProducts();
  const me = all.find(p => p.id === current);
  const picks = all.filter(p => p.id !== current && p.totalStock > 0 && (!me || p.section === me.section)).slice(0, 4);
  if (picks.length === 0) return null;
  return (
    <div className="mt-16 grid gap-5 md:mt-24 md:gap-8">
      <h2 className="text-[24px] leading-[1.1] md:text-[34px]">You may also like</h2>
      <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-4 md:gap-6">
        {picks.map(p => <ProductCard key={p.id} product={p} />)}
      </div>
    </div>
  );
}
