import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

// Groundwork layout: structure only. The visual design replaces this once it is approved.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hoardlavish.com'),
  title: { default: 'Hoard Lavish', template: '%s · Hoard Lavish' },
  description: 'Hoard Lavish menswear: shirts, polos, chinos, linen and more. Island-wide delivery in Sri Lanka.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#111111',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-white text-neutral-900">
        <header className="border-b border-neutral-200">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
            <Link href="/" className="text-lg font-semibold tracking-[0.2em]">HOARD LAVISH</Link>
            <nav className="flex gap-5 text-sm">
              <Link href="/">Shop</Link>
              <Link href="/bag" aria-label="Shopping bag">Bag</Link>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-neutral-200 text-sm text-neutral-500">
          <div className="mx-auto max-w-6xl px-4 py-8">© Hoard Lavish</div>
        </footer>
      </body>
    </html>
  );
}
