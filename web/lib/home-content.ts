import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { db, isDbConfigured } from './supabase-server';
import { DEMO_HERO_POSTER, isDemo } from './demo-catalog';
import { normalizeHero, type HomeHero } from './hero-core';
import { DEFAULT_BRANDS, GOOGLE_REVIEWS, normalizeBrands, normalizeTestimonials, type Testimonial } from './home-extras-core';

export type { HomeHero, HeroSlide } from './hero-core';

/** Deployment-wide fallback media (env), used only when the POS has not set any slide. */
const ENV_MEDIA = {
  videoUrl: process.env.NEXT_PUBLIC_HERO_VIDEO_URL || null,
  posterUrl: process.env.NEXT_PUBLIC_HERO_POSTER_URL || null,
};

/**
 * The Home hero: a web_content_blocks row with placement 'home_hero', edited in the POS (Website → Home banner).
 * `data` holds the headline, text, button and up to six image/video slides; `normalizeHero` (hero-core.ts) turns
 * whatever is stored into something safe to draw, and falls back to the defaults. The POS refreshes tag `home`.
 */
export async function getHomeHero(): Promise<HomeHero> {
  'use cache';
  cacheTag('catalog', 'home');
  cacheLife('hours');
  if (isDemo()) {
    // the shop's own banner clip (HEVC from the phone, re-encoded to H.264 so every browser plays it), trimmed before its white end card
    if (!ENV_MEDIA.videoUrl) return normalizeHero({ slides: [{ kind: 'VIDEO', url: '/preview/hero.mp4', posterUrl: '/preview/hero-poster.webp' }] }, ENV_MEDIA);
    return normalizeHero(null, { ...ENV_MEDIA, posterUrl: ENV_MEDIA.posterUrl ?? DEMO_HERO_POSTER });
  }
  if (!isDbConfigured()) return normalizeHero(null, ENV_MEDIA);
  const { data } = await db().from('web_content_blocks').select('data').eq('placement', 'home_hero').eq('is_active', true)
    .order('sort').limit(1).maybeSingle();
  return normalizeHero(data?.data, ENV_MEDIA);
}

/** The brand names in the strip under the hero. The shop owner edits them in the POS later; until then it is the shop's own name. */
export async function getHomeBrands(): Promise<string[]> {
  'use cache';
  cacheTag('catalog', 'home');
  cacheLife('hours');
  if (isDemo() || !isDbConfigured()) return [...DEFAULT_BRANDS];
  const { data } = await db().from('web_content_blocks').select('data').eq('placement', 'home_strip').eq('is_active', true)
    .order('sort').limit(1).maybeSingle();
  return normalizeBrands(data?.data);
}

/**
 * Customer quotes above the footer: the owner's own (placement `testimonials`) when there are any, otherwise the real
 * Google reviews of the shop kept in home-extras-core.
 */
export async function getTestimonials(): Promise<Testimonial[]> {
  'use cache';
  cacheTag('catalog', 'home');
  cacheLife('hours');
  if (isDemo() || !isDbConfigured()) return GOOGLE_REVIEWS;
  const { data } = await db().from('web_content_blocks').select('data').eq('placement', 'testimonials').eq('is_active', true)
    .order('sort').limit(1).maybeSingle();
  const own = normalizeTestimonials(data?.data);
  return own.length ? own : GOOGLE_REVIEWS;
}
