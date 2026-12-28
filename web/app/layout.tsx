import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Inter, Inter_Tight } from 'next/font/google';
import { Suspense } from 'react';
import './globals.css';
import { CartProvider } from '@/components/cart';
import { BagPanel } from '@/components/bag-panel';
import { LoyaltyPopup } from '@/components/loyalty-popup';
import { Tracker } from '@/components/track';
import { AnalyticsTags } from '@/components/analytics-tags';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { Loader } from '@/components/loader';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const mono = Geist_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-geist-mono', display: 'swap' });
const interTight = Inter_Tight({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-inter-tight', display: 'swap' });

// Decides before first paint whether the Home loader runs (first visit in a session, or Home with ?loader; motion allowed). Fails open after 6s.
const LOADER_GATE = `try{if(location.pathname==='/'&&(!sessionStorage.getItem('hl_seen')||/[?&]loader/.test(location.search))&&!matchMedia('(prefers-reduced-motion: reduce)').matches){var d=document.documentElement;d.setAttribute('data-loader','');setTimeout(function(){d.removeAttribute('data-loader')},/[?&]slow/.test(location.search)?30000:6000)}}catch(e){}`;

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hoardlavish.com'),
  title: { default: 'Hoard Lavish', template: '%s · Hoard Lavish' },
  description: 'Hoard Lavish menswear: shirts, polos, chinos, linen and more. Island-wide delivery in Sri Lanka.',
  openGraph: { siteName: 'Hoard Lavish', type: 'website' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#151412',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${inter.variable} ${interTight.variable} ${mono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOADER_GATE }} />
      </head>
      <body className="flex min-h-full flex-col bg-cream text-ink">
        <CartProvider>
          <Suspense fallback={null}><Tracker /></Suspense>
          <Loader />
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-cream focus:p-2">Skip to content</a>
          <Suspense fallback={<div className="h-16 md:h-[88px]" />}>
            <SiteHeader />
          </Suspense>
          <main id="main" className="flex-1">{children}</main>
          <Suspense fallback={null}>
            <SiteFooter />
          </Suspense>
          <Suspense fallback={null}><BagPanel /></Suspense>
          <Suspense fallback={null}><LoyaltyPopup /></Suspense>
          <AnalyticsTags />
        </CartProvider>
      </body>
    </html>
  );
}
