import Link from 'next/link';
import { Suspense } from 'react';
import { cacheLife, cacheTag } from 'next/cache';
import { getProducts, getSettings } from '@/lib/catalog';
import { DEMO_OFFERS, DEMO_PRODUCTS, isDemo } from '@/lib/demo-catalog';
import { getHomeBrands, getHomeHero, getTestimonials, type HomeHero } from '@/lib/home-content';
import { describeOffer } from '@/lib/offers-core';
import { loadLiveOffers } from '@/lib/store-data';
import { OFFER_BANNER_PREFIX, OFFER_STOCK_IMAGES, normalizeOfferBanner, stockImageFor, offerIdFromPlacement, pickHomeOffers, type OfferBannerData } from '@/lib/offer-banner-core';
import { db, isDbConfigured } from '@/lib/supabase-server';
import { Garment } from '@/components/garment';
import { HeroCarousel } from '@/components/hero-carousel';
import { Arrow } from '@/components/icons';
import { BrandStrip } from '@/components/brand-strip';
import { HowItWorks } from '@/components/how-it-works';
import { Lookbook } from '@/components/lookbook';
import { OutfitFigure } from '@/components/outfit-figure';
import { OfferBanners } from '@/components/offer-banners';
import { Testimonials } from '@/components/testimonials';
import { resolveOutfits } from '@/lib/outfits-core';
import { ProductCard } from './product-card';

/** The 15 second "buy with an offer" motion graphic made from real store screens (docs/website/how-video), one cut per screen size. */
const HOW_VIDEO = {
  desktop: { src: '/how/offer-purchase-desktop.mp4', poster: '/how/offer-purchase-desktop-poster.webp' },
  phone: { src: '/how/offer-purchase-phone.mp4', poster: '/how/offer-purchase-phone-poster.webp' },
};
/** A video set in the environment (one file for every screen) replaces the built-in pair. */
function howVideo() {
  const src = process.env.NEXT_PUBLIC_HOW_VIDEO_URL;
  if (!src) return HOW_VIDEO;
  const one = { src, poster: process.env.NEXT_PUBLIC_HOW_POSTER_URL || null };
  return { desktop: one, phone: one };
}

/** Home, per design board v3: full-screen video hero that melts into the page, then big type and lots of space. */
export default function Home() {
  return (
    <>
      <Suspense fallback={<div className="h-[100svh] bg-dark" />}>
        <Hero />
      </Suspense>
      <Suspense fallback={null}><Brands /></Suspense>
      <Suspense fallback={null}><Outfits /></Suspense>
      <Suspense fallback={null}><Recommendations /></Suspense>
      <Suspense fallback={null}><Offers /></Suspense>
      <HowItWorks video={howVideo()} />
      <Suspense fallback={null}><Quotes /></Suspense>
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
  // Set in the POS (Website → Home banner): one image or video, or several as a carousel.
  if (hero.slides.length > 0) return <HeroCarousel slides={hero.slides} intervalSec={hero.intervalSec} />;
  // No media yet: the dark space from the board, with a faint garment line.
  return (
    <div className="kb absolute inset-0 bg-[radial-gradient(120%_90%_at_60%_35%,#3A352F_0%,#26231F_55%,#171513_100%)]">
      <div className="absolute inset-x-0 top-0 h-[var(--vh)]">
        <Garment title="shirt" dark size="max(30vw, min(64vw, 420px))" className="max-md:items-start max-md:pt-[12vh]" />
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

// ---------- under the hero, in the order of the design: brand strip, outfits, recommendations, offers, how buying works, quotes
async function Brands() {
  return <BrandStrip brands={await getHomeBrands()} />;
}

async function Outfits() {
  const outfits = resolveOutfits(await getProducts());
  if (outfits.length < 3) return null;
  return <Lookbook outfits={outfits} />;
}

interface OfferRow { id: string; title: string; text: string; ctaLabel: string; imageUrl: string | null; productIds: string[] }

/**
 * The offers shown on Home: live web offers made in the POS (Settings → Offers) with their own banner extras
 * (`web_content_blocks`, placement `offer:<id>`: picture, button text, show/hide). Name = headline, description = words,
 * ticked products = what the banner shows when no picture was uploaded.
 */
async function homeOffers(): Promise<OfferRow[]> {
  'use cache';
  cacheTag('catalog', 'offers');
  cacheLife('hours');
  if (isDemo()) {
    return DEMO_OFFERS.map((o, i) => ({
      id: `demo-o${i}`, title: o.title, text: o.text, ctaLabel: 'See the offer', imageUrl: null,
      productIds: DEMO_PRODUCTS.filter(p => o.slugs.includes(p.slug)).flatMap(p => p.variants.map(v => v.productId)),
    }));
  }
  if (!isDbConfigured()) return [];
  const settings = await getSettings();
  if (!settings.fulfilmentBranchId) return [];
  const [{ offers }, blocks] = await Promise.all([
    loadLiveOffers(settings.fulfilmentBranchId),
    db().from('web_content_blocks').select('placement, data').like('placement', `${OFFER_BANNER_PREFIX}%`).eq('is_active', true),
  ]);
  const banners = new Map<string, OfferBannerData>();
  for (const r of blocks.data ?? []) {
    const id = offerIdFromPlacement(String(r.placement));
    if (id) banners.set(id, normalizeOfferBanner(r.data));
  }
  return pickHomeOffers(offers, banners).map(o => ({
    id: o.id, title: o.name, text: o.description || describeOffer(o),
    ctaLabel: o.banner.ctaLabel, imageUrl: o.banner.imageUrl, productIds: o.productIds,
  }));
}

function SecHead({ title, link, href }: { title: string; link?: string; href?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h2 className="text-[28px] leading-[1.1] tracking-[-0.035em] md:text-[44px]">{title}</h2>
      {link && href && <Link href={href} className="border-b border-ink py-3 text-[15px] leading-5">{link}</Link>}
    </div>
  );
}

async function Recommendations() {
  const products = await getProducts();
  if (products.length === 0) {
    return <p className="page-pad pb-24 text-muted">No products are published yet. Tick “On website” on products in the POS.</p>;
  }
  const picks = products.filter(p => p.totalStock > 0).slice(0, 8);
  return (
    <section className="page-pad grid gap-6 pb-24 md:gap-10 md:pb-40">
      <SecHead title="Our recommendations" link="Shop all" href="/collections" />
      <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-4 md:gap-x-6 md:gap-y-12">
        {picks.map((p, i) => <ProductCard key={p.id} product={p} newTag={i < 4} />)}
      </div>
    </section>
  );
}

/**
 * Offer banners from the live offers, mirrored, on one calm cream surface (no divider). The picture is the one uploaded for
 * the offer in the POS, else one of the stock pictures (rail / folded shirts / the model in different poses).
 */
async function Offers() {
  const [rows, products] = await Promise.all([homeOffers(), getProducts()]);
  if (rows.length === 0) return null;
  const banners = rows.map((r, i) => {
    const ids = new Set(r.productIds);
    const mine = ids.size ? products.filter(p => p.variants.some(v => ids.has(v.productId))) : [];
    // demo offers: spread the stock pictures in order so the preview shows no-model and model shots alternately
    const stock = isDemo() ? OFFER_STOCK_IMAGES[(i * 2) % OFFER_STOCK_IMAGES.length]! : stockImageFor(r.id);
    const visual = r.imageUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={r.imageUrl} alt={r.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={stock.src} alt={stock.alt} loading="lazy" className="absolute inset-0 h-full w-full object-contain object-center" />
    );
    return {
      title: r.title, text: r.text, ctaLabel: r.ctaLabel, visual,
      pictured: !!r.imageUrl,
      items: mine.slice(0, 4).map(p => ({ slug: p.slug, title: p.title })),
    };
  });
  return <OfferBanners banners={banners} />;
}

async function Quotes() {
  return <Testimonials items={await getTestimonials()} />;
}
