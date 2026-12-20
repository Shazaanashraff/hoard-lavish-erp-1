import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hoardlavish.com';
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/bag', '/checkout', '/order/', '/account', '/track', '/wishlist', '/search'] }],
    sitemap: `${site}/sitemap.xml`,
  };
}
