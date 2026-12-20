import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import './globals.css';
import { CartProvider } from '@/components/cart';
import { Tracker } from '@/components/track';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

// Visual design replaces this once approved (docs/ecommerce/01-DECISIONS.md B4); structure and behaviour are final.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hoardlavish.com'),
  title: { default: 'Hoard Lavish', template: '%s · Hoard Lavish' },
  description: 'Hoard Lavish menswear: shirts, polos, chinos, linen and more. Island-wide delivery in Sri Lanka.',
  openGraph: { siteName: 'Hoard Lavish', type: 'website' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#111111',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-white text-neutral-900">
        <CartProvider>
          <Suspense fallback={null}><Tracker /></Suspense>
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:bg-white focus:p-2">Skip to content</a>
          <Suspense fallback={<div className="h-14 border-b border-neutral-200" />}>
            <SiteHeader />
          </Suspense>
          <main id="main" className="flex-1">{children}</main>
          <Suspense fallback={null}>
            <SiteFooter />
          </Suspense>
        </CartProvider>
      </body>
    </html>
  );
}
