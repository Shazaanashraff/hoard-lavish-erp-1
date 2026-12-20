import Link from 'next/link';
import { Suspense } from 'react';
import { cacheLife, cacheTag } from 'next/cache';
import { getCollections, getProducts, getSettings } from '@/lib/catalog';
import { DEMO_OFFERS, isDemo } from '@/lib/demo-catalog';
import { getHomeHero, type HomeHero } from '@/lib/home-content';
import { describeOffer } from '@/lib/offers-core';
import { loadLiveOffers } from '@/lib/store-data';
import { isDbConfigured } from '@/lib/supabase-server';
import { formatLKR } from '@/lib/money';
import { Garment } from '@/components/garment';
import { Arrow } from '@/components/icons';
import type { WebCollection, WebProduct } from '@/lib/types';
import { ProductCard } from './product-card';

/** Home, per design board v3: full-screen video hero that melts into the page, then big type and lots of space. */
export default function Home() {
  return (
    <>
      <Suspense fallback={<div className="h-[100svh] bg-dark" />}>
        <Hero />
      </Suspense>
      <Suspense fallback={null}>
        <Sections />
      </Suspense>
    </>
  );
}

// ---------- hero + the line under it: one block, one background
const VEIL = [
  'rgba(21,20,18,.42) 0',
  'rgba(21,20,18,0) calc(var(--vh) * .2)',
  'rgba(21,20,18,0) calc(var(--vh) * .45)',
  'rgba(21,20,18,.62) calc(var(--vh) * .9)',
  'rgba(40,37,34,.66) var(--vh)',
  'rgba(104,98,90,.62) calc(var(--vh) + 90px)',
  'rgba(178,172,163,.74) calc(var(--vh) + 190px)',
  'rgba(226,221,213,.92) calc(var(--vh) + 290px)',
  '#F4F0E9 calc(var(--vh) + 380px)',
].join(', ');

async function Hero() {
  const hero = await getHomeHero();
  return (
    <section className="relative overflow-clip text-cream [--vh:max(560px,100svh)] max-md:[--vh:min(max(560px,100svh),844px)]">
      <div className="absolute inset-x-0 top-0 h-[calc(var(--vh)+382px)] overflow-hidden">
        <HeroMedia hero={hero} />
        <div aria-hidden className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${VEIL})` }} />
      </div>
      <div className="relative flex h-[var(--vh)] flex-col justify-end px-5 pb-[calc(36px+env(safe-area-inset-bottom))] md:px-12 md:pb-[14vh]">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-12">
          <div className="grid gap-4 md:gap-6">
            <Headline text={hero.title} />
            <p className="in max-w-[300px] text-base leading-6 text-cream/80 [animation-delay:600ms] md:max-w-[480px] md:text-[19px] md:leading-7">{hero.body}</p>
          </div>
          <div className="in mt-2 flex items-center gap-8 [animation-delay:750ms] md:mt-0">
            <span aria-hidden className="hidden h-14 w-px bg-cream/35 md:block" />
            <Link href={hero.ctaHref} className="btn-cream w-full md:w-auto md:min-h-[58px]">{hero.ctaLabel}<Arrow /></Link>
          </div>
        </div>
      </div>
      <div className="relative px-5 pb-24 pt-[200px] md:px-12 md:pb-40 md:pt-[260px]">
        <p className="rv font-display max-w-[1180px] text-[30px] font-medium leading-[1.12] tracking-[-0.04em] text-ink md:text-[clamp(40px,4.2vw,64px)]">
          <Statement />
        </p>
      </div>
    </section>
  );
}

function HeroMedia({ hero }: { hero: HomeHero }) {
  if (hero.videoUrl) {
    return (
      <video
        className="kb absolute inset-0 h-full w-full object-cover" src={hero.videoUrl} poster={hero.posterUrl ?? undefined}
        autoPlay muted loop playsInline preload="metadata" aria-hidden
      />
    );
  }
  if (hero.posterUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="kb absolute inset-0 h-full w-full object-cover" src={hero.posterUrl} alt="" />;
  }
  // No video yet: the dark space from the board, with a faint garment line.
  return (
    <div className="kb absolute inset-0 bg-[radial-gradient(120%_90%_at_60%_35%,#3A352F_0%,#26231F_55%,#171513_100%)]">
      <div className="absolute inset-x-0 top-0 h-[var(--vh)]">
        <Garment title="shirt" dark size="min(64vw, 30vw + 200px)" className="max-md:place-items-start max-md:pt-[12vh]" />
      </div>
    </div>
  );
}

function Headline({ text }: { text: string }) {
  let i = 0;
  return (
    <h1 className="m-0 text-[48px] font-medium leading-[0.98] tracking-[-0.05em] text-cream md:text-[clamp(64px,8.3vw,132px)]">
      {text.split('|').map((line, li) => (
        <span key={li} className="block">
          {line.trim().split(/\s+/).map(w => {
            const d = 200 + i++ * 70;
            return <span key={w + d}><span className="w"><span style={{ animationDelay: `${d}ms` }}>{w}</span></span>{' '}</span>;
          })}
        </span>
      ))}
    </h1>
  );
}

const STATEMENT_A = 'Clothes for long, warm days. Light fabrics and easy fits,'.split(' ');
const STATEMENT_B = 'with a shop in Ethul Kotte where you can try them on.'.split(' ');

function Statement() {
  const all = [...STATEMENT_A, ...STATEMENT_B];
  return all.map((w, i) => {
    const s = 4 + (40 * i) / all.length;
    return (
      <span key={i}>
        <span className={`rw ${i >= STATEMENT_A.length ? 'text-muted' : ''}`} style={{ animationRange: `cover ${s.toFixed(1)}% cover ${(s + 9).toFixed(1)}%` }}>{w}</span>{' '}
      </span>
    );
  });
}

// ---------- everything under the hero
interface OfferRow { title: string; text: string }

async function homeOffers(): Promise<OfferRow[]> {
  'use cache';
  cacheTag('catalog', 'offers');
  cacheLife('hours');
  if (isDemo()) return DEMO_OFFERS;
  if (!isDbConfigured()) return [];
  const settings = await getSettings();
  if (!settings.fulfilmentBranchId) return [];
  const { offers } = await loadLiveOffers(settings.fulfilmentBranchId);
  return offers.sort((a, b) => b.priority - a.priority).slice(0, 3)
    .map(o => ({ title: o.name, text: o.description || describeOffer(o) }));
}

async function Sections() {
  const [products, collections, offers] = await Promise.all([getProducts(), getCollections(), homeOffers()]);
  if (products.length === 0) {
    return <p className="page-pad pb-24 text-muted">No products are published yet. Tick “On website” on products in the POS.</p>;
  }
  const inStock = products.filter(p => p.totalStock > 0);
  const feature = products.find(p => /linen/i.test(p.title) && p.totalStock > 0) ?? inStock[0];
  return (
    <>
      <NewIn products={products.slice(0, 4)} />
      {feature && <Feature product={feature} />}
      <Loop products={products.slice(0, 10)} />
      <Collections collections={collections} products={products} />
      {offers.length > 0 && <Offers rows={offers} />}
      <Duo />
    </>
  );
}

function SecHead({ title, link, href }: { title: string; link?: string; href?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h2 className="text-[28px] leading-[1.1] tracking-[-0.035em] md:text-[44px]">{title}</h2>
      {link && href && <Link href={href} className="border-b border-ink py-3 text-[15px] leading-5">{link}</Link>}
    </div>
  );
}

function NewIn({ products }: { products: WebProduct[] }) {
  return (
    <section className="page-pad grid gap-6 pb-24 md:gap-10 md:pb-40">
      <SecHead title="New in" link="Shop all" href="/collections" />
      <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-4 md:gap-6">
        {products.map(p => <ProductCard key={p.id} product={p} newTag />)}
      </div>
    </section>
  );
}

function Feature({ product: p }: { product: WebProduct }) {
  const word = /linen/i.test(p.title) ? 'Linen' : p.title.split(' ').slice(-1)[0];
  const img = p.media.find(m => m.kind === 'IMAGE');
  const colours = p.colors.length > 1 ? `${p.colors.length} colours · ` : '';
  const noun = p.title.split(' ').slice(-1)[0].toLowerCase();
  return (
    <section className="relative h-[760px] overflow-hidden bg-ink text-cream md:h-[940px]">
      <p className="absolute left-5 top-9 text-sm leading-none text-cream/70 md:left-12 md:top-[100px] md:text-[15px]">The {word.toLowerCase()} edit</p>
      <div aria-hidden className="font-display absolute inset-x-0 top-[200px] text-center text-[150px] font-medium leading-none tracking-[-0.06em] text-goldl md:top-[250px] md:text-[min(380px,26vw)] md:tracking-[-0.065em]">
        {word}
      </div>
      <div className="absolute inset-x-[70px] top-24 aspect-[3/4] md:left-1/2 md:right-auto md:top-[120px] md:w-[420px] md:-translate-x-1/2 md:shadow-[0_40px_80px_rgba(0,0,0,.35)]">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img.url} alt={img.alt || p.title} className="h-full w-full object-cover" loading="lazy" />
        ) : <Garment title={p.title} color={p.colors[0]} size="52%" />}
      </div>
      <div className="absolute inset-x-5 bottom-7 grid gap-3.5 md:inset-x-12 md:bottom-10 md:flex md:items-end md:justify-between">
        <div className="grid gap-3">
          <h2 className="text-[34px] leading-[1.1] text-cream md:text-[56px]">{p.title}</h2>
          <span className="text-[15px] leading-[22px] text-cream/75 md:text-base">{colours}{formatLKR(p.minPrice)}</span>
        </div>
        <Link href={`/products/${p.slug}`} className="btn-ghost w-full md:w-auto">See the {noun}<Arrow /></Link>
      </div>
    </section>
  );
}

const LOOP_WORDS = ['Linen', 'Shirts', 'Trousers', 'Kurta sets', 'Cut in Colombo', 'Made for the heat'];

function Loop({ products }: { products: WebProduct[] }) {
  const half = LOOP_WORDS.map(w => (
    <span key={w} className="flex items-center whitespace-nowrap">
      {w}<span aria-hidden className="mx-6 inline-block h-2.5 w-2.5 -translate-y-1.5 rounded-full bg-goldl md:mx-12 md:h-5 md:w-5 md:-translate-y-4" />
    </span>
  ));
  const cards = (copy: boolean) => (
    <div className="flex" aria-hidden={copy || undefined} inert={copy || undefined}>
      {products.map(p => (
        <div key={p.id} className="w-[200px] flex-none pr-3 md:w-[320px] md:pr-6">
          <ProductCard product={p} compact />
        </div>
      ))}
    </div>
  );
  return (
    <section className="grid gap-7 pb-24 pt-24 md:gap-12 md:pb-40 md:pt-40">
      <div className="mqw" aria-hidden>
        <div className="mq font-display items-center text-[56px] font-medium leading-[1.05] tracking-[-0.05em] [--t:38s] md:text-[128px] md:[--t:55s]">
          <div className="flex items-center">{half}</div><div className="flex items-center">{half}</div>
        </div>
      </div>
      <div className="page-pad">
        <SecHead title="Most loved" link="Shop all" href="/collections" />
      </div>
      <div className="mqw">
        <div className="mq rev [--t:45s] md:[--t:70s]">{cards(false)}{cards(true)}</div>
      </div>
    </section>
  );
}

function Collections({ collections, products }: { collections: WebCollection[]; products: WebProduct[] }) {
  const byId = new Map(products.map(p => [p.id, p]));
  const tiles = collections.filter(c => c.productIds.length > 0).slice(0, 3);
  if (tiles.length === 0) return null;
  return (
    <section className="grid gap-6 pb-24 md:gap-10 md:px-12 md:pb-40">
      <div className="page-pad md:p-0"><SecHead title="Collections" /></div>
      <div className="flex gap-3 overflow-x-auto px-5 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0">
        {tiles.map(c => {
          const first = byId.get(c.productIds[0]);
          const img = c.imageUrl ?? first?.media.find(m => m.kind === 'IMAGE')?.url ?? null;
          return (
            <Link key={c.id} href={`/collections/${c.slug}`} className="press relative block aspect-[3/4] w-[280px] flex-none text-cream md:w-auto">
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : <Garment title={first?.title ?? c.title} color={first?.colors[0]} size="44%" />}
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(21,20,18,0)_55%,rgba(21,20,18,.55)_100%)]" />
              <div className="absolute inset-x-4 bottom-4 flex items-end justify-between md:inset-x-7 md:bottom-6">
                <span className="font-display text-[28px] font-medium leading-none tracking-[-0.04em] md:text-[44px]">{c.title}</span>
                <span className="text-sm leading-none">Shop</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function Offers({ rows }: { rows: OfferRow[] }) {
  return (
    <section className="page-pad grid gap-6 pb-24 md:gap-10 md:pb-40">
      <SecHead title="This week" link="All offers" href="/offers" />
      <div className="border-b border-line2">
        {rows.map(r => (
          <Link key={r.title} href="/offers" className="press grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 border-t border-line2 py-6 md:grid-cols-[1fr_1fr_auto] md:gap-12 md:py-9">
            <span className="font-display text-[30px] font-medium leading-none tracking-[-0.045em] md:text-[56px]">{r.title}</span>
            <span className="col-start-1 text-[15px] leading-[22px] text-muted md:col-start-auto md:text-lg md:leading-[26px]">{r.text}</span>
            <span className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto"><Arrow /></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Duo() {
  const blk = (t: string, s: string, cta: string, href: string) => (
    <div className="grid content-start gap-4 border-t border-ink pt-6">
      <h2 className="text-[28px] leading-[1.1] md:text-[40px]">{t}</h2>
      <p className="max-w-[440px] text-base leading-[25px] text-muted md:text-lg md:leading-7">{s}</p>
      <div className="mt-2"><Link href={href} className="btn-line min-h-[50px]">{cta}</Link></div>
    </div>
  );
  return (
    <section className="page-pad grid gap-14 pb-24 md:grid-cols-2 md:gap-12 md:pb-40">
      {blk('Gift cards', 'Buy one here, spend it online or at the store.', 'Choose a gift card', '/gift-cards')}
      {blk('Pick up in store', 'Order online and collect from the store. We text you when it is ready.', 'How pick-up works', '/pages/shipping')}
    </section>
  );
}
