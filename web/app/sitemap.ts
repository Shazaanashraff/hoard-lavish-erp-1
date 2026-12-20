import type { MetadataRoute } from 'next';
import { getCollections, getProducts } from '@/lib/catalog';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hoardlavish.com';
  const [products, collections] = await Promise.all([getProducts(), getCollections()]);
  const fixed = ['', '/offers', '/gift-cards', '/size-guide', '/pages/shipping', '/pages/returns', '/pages/about', '/pages/contact', '/pages/privacy', '/pages/terms'];
  return [
    ...fixed.map(p => ({ url: `${site}${p}`, changeFrequency: 'weekly' as const })),
    ...collections.map(c => ({ url: `${site}/collections/${c.slug}`, changeFrequency: 'daily' as const })),
    ...products.map(p => ({ url: `${site}/products/${p.slug}`, changeFrequency: 'daily' as const })),
  ];
}
