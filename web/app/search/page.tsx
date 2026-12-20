import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getProducts } from '@/lib/catalog';
import { ProductCard } from '../product-card';
import { SearchBox } from './search-box';
import { TrackSearch } from './track-search';

export const metadata: Metadata = { title: 'Search', robots: { index: false } };

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

async function Results({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q;
  const q = norm(String(Array.isArray(raw) ? raw[0] : raw ?? '').slice(0, 80));
  const products = await getProducts();
  const words = q.split(' ').filter(Boolean);
  const hits = words.length
    ? products.filter(p => {
        const hay = norm([p.title, p.description, p.colors.join(' '), p.sizes.join(' '), p.section].join(' '));
        return words.every(w => hay.includes(w));
      })
    : [];
  return (
    <>
      <SearchBox initial={q} />
      {words.length > 0 && <TrackSearch term={q} results={hits.length} />}
      {words.length === 0 ? (
        <p className="mt-6 text-muted">Type a product, colour or size, like “linen shirt”.</p>
      ) : hits.length === 0 ? (
        <p className="mt-6 text-muted">Nothing matched “{q}”. Try a shorter word, or browse the <a href="/" className="underline">whole shop</a>.</p>
      ) : (
        <>
          <p className="mt-4 text-sm text-muted">{hits.length} result{hits.length === 1 ? '' : 's'}</p>
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">{hits.map(p => <ProductCard key={p.id} product={p} />)}</div>
        </>
      )}
    </>
  );
}

export default function SearchPage({ searchParams }: PageProps<'/search'>) {
  return (
    <section className="mx-auto max-w-[1440px] page-pad py-10 md:py-14">
      <h1 className="mb-4 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Search</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
