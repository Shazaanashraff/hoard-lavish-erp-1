import Link from 'next/link';
import { getCollections } from '@/lib/catalog';
import { BagLink } from './bag-link';

export async function SiteHeader() {
  const collections = (await getCollections()).filter(c => c.showInMenu).slice(0, 6);
  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="text-base font-semibold tracking-[0.22em] sm:text-lg">HOARD LAVISH</Link>
        <nav aria-label="Main" className="hidden items-center gap-5 text-sm md:flex">
          <Link href="/" className="hover:underline">Shop</Link>
          {collections.map(c => <Link key={c.id} href={`/collections/${c.slug}`} className="hover:underline">{c.title}</Link>)}
          <Link href="/offers" className="hover:underline">Offers</Link>
        </nav>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/search" aria-label="Search" className="hover:underline">Search</Link>
          <Link href="/account" className="hidden hover:underline sm:inline">Account</Link>
          <BagLink />
        </div>
      </div>
    </header>
  );
}
