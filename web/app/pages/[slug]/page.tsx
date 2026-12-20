import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getSettings } from '@/lib/catalog';
import { db, isDbConfigured } from '@/lib/supabase-server';
import { cacheLife, cacheTag } from 'next/cache';

/**
 * Shipping, returns, privacy, terms, about and contact. The words are the owner's: they are edited in the POS
 * (Website → Settings → Pages) and stored in web_content_blocks (placement "page:<slug>"). Until a page is
 * written the site says so plainly and shows how to reach the shop.
 */
const KNOWN: Record<string, string> = {
  shipping: 'Shipping', returns: 'Returns & exchanges', privacy: 'Privacy', terms: 'Terms', about: 'About us', contact: 'Contact',
};

async function loadPage(slug: string): Promise<{ title: string; body: string } | null> {
  'use cache';
  cacheTag('catalog', `page:${slug}`);
  cacheLife('hours');
  if (!isDbConfigured()) return null;
  const { data } = await db().from('web_content_blocks').select('data').eq('placement', `page:${slug}`).eq('is_active', true).limit(1).maybeSingle();
  const d = data?.data as { title?: string; body?: string } | undefined;
  return d?.body ? { title: d.title || KNOWN[slug], body: d.body } : null;
}

export function generateStaticParams() {
  return Object.keys(KNOWN).map(slug => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<'/pages/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  return KNOWN[slug] ? { title: KNOWN[slug] } : {};
}

async function PageBody({ slug }: { slug: string }) {
  if (!KNOWN[slug]) notFound();
  const [page, s] = await Promise.all([loadPage(slug), getSettings()]);
  const wa = s.whatsappNumber.replace(/\D/g, '');
  return (
    <>
      <h1 className="mb-8 md:mb-10 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">{page?.title ?? KNOWN[slug]}</h1>
      {page ? (
        <div className="space-y-4 text-ink">{page.body.split(/\n{2,}/).map((para, i) => <p key={i} className="whitespace-pre-line">{para}</p>)}</div>
      ) : (
        <p className="text-muted">This page is coming soon. If you need anything in the meantime, we’re happy to help.</p>
      )}
      {(slug === 'contact' || !page) && (
        <ul className="mt-6 space-y-1 text-sm">
          {s.supportPhone && <li>Phone: <a className="underline" href={`tel:${s.supportPhone}`}>{s.supportPhone}</a></li>}
          {s.supportEmail && <li>Email: <a className="underline" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a></li>}
          {wa && <li>WhatsApp: <a className="underline" href={`https://wa.me/${wa}`} rel="noopener">message us</a></li>}
        </ul>
      )}
      <p className="mt-10 text-sm"><Link href="/" className="underline">Back to the shop</Link></p>
    </>
  );
}

async function Resolved({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PageBody slug={slug} />;
}

export default function ContentPage({ params }: PageProps<'/pages/[slug]'>) {
  return (
    <section className="mx-auto max-w-2xl page-pad py-10">
      <Suspense fallback={<p className="text-muted/70">Loading…</p>}><Resolved params={params} /></Suspense>
    </section>
  );
}
