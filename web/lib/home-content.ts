import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { db, isDbConfigured } from './supabase-server';
import { DEMO_HERO_POSTER, isDemo } from './demo-catalog';
import { normalizeHero, type HomeHero } from './hero-core';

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
  if (isDemo()) return normalizeHero(null, { ...ENV_MEDIA, posterUrl: ENV_MEDIA.posterUrl ?? DEMO_HERO_POSTER });
  if (!isDbConfigured()) return normalizeHero(null, ENV_MEDIA);
  const { data } = await db().from('web_content_blocks').select('data').eq('placement', 'home_hero').eq('is_active', true)
    .order('sort').limit(1).maybeSingle();
  return normalizeHero(data?.data, ENV_MEDIA);
}
