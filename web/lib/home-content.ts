import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { db, isDbConfigured } from './supabase-server';
import { DEMO_HERO_POSTER, isDemo } from './demo-catalog';

export interface HomeHero {
  /** "|" starts a new line in the headline. */
  title: string;
  body: string;
  videoUrl: string | null;
  posterUrl: string | null;
  ctaLabel: string;
  ctaHref: string;
}

const DEFAULT_HERO: HomeHero = {
  title: 'Linen, made | for the heat.',
  body: 'Relaxed shirts, pants and tees, cut in our own patterns.',
  videoUrl: process.env.NEXT_PUBLIC_HERO_VIDEO_URL || null,
  posterUrl: process.env.NEXT_PUBLIC_HERO_POSTER_URL || null,
  ctaLabel: 'Shop new in',
  ctaHref: '/collections',
};

/**
 * The Home hero: a web_content_blocks row with placement 'home_hero' (data: title, body, videoUrl, posterUrl,
 * ctaLabel, ctaHref) when the owner has set one, else the defaults above. Read-only here.
 */
export async function getHomeHero(): Promise<HomeHero> {
  'use cache';
  cacheTag('catalog', 'home');
  cacheLife('hours');
  if (isDemo()) return { ...DEFAULT_HERO, posterUrl: DEFAULT_HERO.posterUrl ?? DEMO_HERO_POSTER };
  if (!isDbConfigured()) return DEFAULT_HERO;
  const { data } = await db().from('web_content_blocks').select('data').eq('placement', 'home_hero').eq('is_active', true)
    .order('sort').limit(1).maybeSingle();
  const d = (data?.data ?? {}) as Partial<HomeHero>;
  const str = (v: unknown, f: string) => (typeof v === 'string' && v.trim() ? v.trim() : f);
  return {
    title: str(d.title, DEFAULT_HERO.title),
    body: str(d.body, DEFAULT_HERO.body),
    videoUrl: typeof d.videoUrl === 'string' && d.videoUrl ? d.videoUrl : DEFAULT_HERO.videoUrl,
    posterUrl: typeof d.posterUrl === 'string' && d.posterUrl ? d.posterUrl : DEFAULT_HERO.posterUrl,
    ctaLabel: str(d.ctaLabel, DEFAULT_HERO.ctaLabel),
    ctaHref: str(d.ctaHref, DEFAULT_HERO.ctaHref),
  };
}
