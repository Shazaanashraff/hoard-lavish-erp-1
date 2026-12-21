/**
 * Pure rules for the home banner (hero). No I/O and no imports, so the store, the POS editor and the unit
 * tests all use this one file (the POS imports it from `web/lib`). See docs/plans/website-hero-and-urgency.md.
 *
 * Stored in `web_content_blocks` (placement 'home_hero') as
 * `{ title, body, ctaLabel, ctaHref, intervalSec, slides: [{ kind, url, posterUrl?, alt? }] }`.
 */

export type HeroSlideKind = 'IMAGE' | 'VIDEO';

export interface HeroSlide {
  kind: HeroSlideKind;
  url: string;
  /** Still shown while a video loads (and as its fallback). Videos only. */
  posterUrl: string | null;
  alt: string;
}

export interface HomeHero {
  /** "|" starts a new line in the headline. */
  title: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  slides: HeroSlide[];
  /** Seconds each image stays up when there is more than one slide. */
  intervalSec: number;
}

export const HERO_MAX_SLIDES = 6;
export const HERO_MIN_INTERVAL = 3;
export const HERO_MAX_INTERVAL = 20;
export const HERO_DEFAULT_INTERVAL = 6;

export const DEFAULT_HERO_TEXT = {
  title: 'Linen, made | for the heat.',
  body: 'Relaxed shirts, pants and tees, cut in our own patterns.',
  ctaLabel: 'Shop new in',
  ctaHref: '/collections',
} as const;

/** A file of this site itself ("/preview/hero.mp4"): same origin, so safe, and what the preview catalogue uses. */
export function isLocalMediaPath(u: unknown): u is string {
  return typeof u === 'string' && !u.includes('..') && /^\/(?!\/)[\w./-]{1,200}\.(mp4|webm|webp|jpe?g|png|avif)$/i.test(u.trim());
}

/** Only https links are allowed for media (mixed content would be blocked anyway), and nothing absurdly long. */
export function isSafeMediaUrl(u: unknown): u is string {
  if (typeof u !== 'string') return false;
  const s = u.trim();
  if (s.length === 0 || s.length > 2000 || /\s/.test(s)) return false;
  try {
    return new URL(s).protocol === 'https:';
  } catch {
    return false;
  }
}

/** The button link: a site path ("/collections") or an https link. Anything else falls back. */
export function safeLink(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const s = v.trim();
  if (/^\/(?!\/)[^\s]*$/.test(s) && s.length <= 500) return s;
  return isSafeMediaUrl(s) ? s : fallback;
}

/** Clamp the carousel timing; junk becomes the default. */
export function clampInterval(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : Number.NaN;
  if (!Number.isFinite(n)) return HERO_DEFAULT_INTERVAL;
  return Math.min(HERO_MAX_INTERVAL, Math.max(HERO_MIN_INTERVAL, Math.round(n)));
}

function cleanSlide(raw: unknown): HeroSlide | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isSafeMediaUrl(r.url) && !isLocalMediaPath(r.url)) return null;
  const kind: HeroSlideKind = r.kind === 'VIDEO' ? 'VIDEO' : 'IMAGE';
  return {
    kind,
    url: (r.url as string).trim(),
    posterUrl: kind === 'VIDEO' && (isSafeMediaUrl(r.posterUrl) || isLocalMediaPath(r.posterUrl)) ? (r.posterUrl as string).trim() : null,
    alt: typeof r.alt === 'string' ? r.alt.trim().slice(0, 200) : '',
  };
}

const text = (v: unknown, fallback: string, max = 300): string =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback;

/**
 * Turn whatever is in the database into a hero the store can draw. Never throws.
 * - `slides` wins when it has at least one valid slide (extra and invalid ones are dropped).
 * - Older rows kept a single `videoUrl` / `posterUrl`: those still work.
 * - `fallbackMedia` is the deployment default (env), used when the row has no media at all.
 */
export function normalizeHero(
  raw: unknown,
  fallbackMedia: { videoUrl?: string | null; posterUrl?: string | null } = {},
): HomeHero {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  let slides: HeroSlide[] = Array.isArray(d.slides)
    ? d.slides.map(cleanSlide).filter((s): s is HeroSlide => s !== null).slice(0, HERO_MAX_SLIDES)
    : [];

  if (slides.length === 0) slides = legacySlides(d.videoUrl, d.posterUrl);
  if (slides.length === 0) slides = legacySlides(fallbackMedia.videoUrl, fallbackMedia.posterUrl);

  return {
    title: text(d.title, DEFAULT_HERO_TEXT.title),
    body: text(d.body, DEFAULT_HERO_TEXT.body, 500),
    ctaLabel: text(d.ctaLabel, DEFAULT_HERO_TEXT.ctaLabel, 60),
    ctaHref: safeLink(d.ctaHref, DEFAULT_HERO_TEXT.ctaHref),
    slides,
    intervalSec: clampInterval(d.intervalSec),
  };
}

function legacySlides(videoUrl: unknown, posterUrl: unknown): HeroSlide[] {
  if (isSafeMediaUrl(videoUrl)) {
    return [{ kind: 'VIDEO', url: videoUrl.trim(), posterUrl: isSafeMediaUrl(posterUrl) ? posterUrl.trim() : null, alt: '' }];
  }
  if (isSafeMediaUrl(posterUrl)) return [{ kind: 'IMAGE', url: posterUrl.trim(), posterUrl: null, alt: '' }];
  return [];
}

/**
 * Check what the admin is about to save. Returns a plain-English problem, or null when it is fine.
 * (An empty slide list is allowed: the store then shows its built-in hero.)
 */
export function validateHero(h: HomeHero): string | null {
  if (!h.title.trim()) return 'Give the banner a headline.';
  if (h.title.length > 300) return 'The headline is too long.';
  if (h.slides.length > HERO_MAX_SLIDES) return `A banner can have at most ${HERO_MAX_SLIDES} slides.`;
  for (let i = 0; i < h.slides.length; i++) {
    const s = h.slides[i];
    if (!isSafeMediaUrl(s.url)) return `Slide ${i + 1}: the file link must start with https://`;
    if (s.posterUrl && !isSafeMediaUrl(s.posterUrl)) return `Slide ${i + 1}: the still image link must start with https://`;
  }
  const link = h.ctaHref.trim();
  if (link && safeLink(link, '') === '') return 'The button link must be a page on the site (like /collections) or start with https://';
  return null;
}

/** The JSON saved in `web_content_blocks.data`. */
export function heroToData(h: HomeHero): Record<string, unknown> {
  return {
    title: h.title.trim(),
    body: h.body.trim(),
    ctaLabel: h.ctaLabel.trim(),
    ctaHref: h.ctaHref.trim(),
    intervalSec: clampInterval(h.intervalSec),
    slides: h.slides.map(s => ({
      kind: s.kind,
      url: s.url.trim(),
      ...(s.kind === 'VIDEO' && s.posterUrl ? { posterUrl: s.posterUrl.trim() } : {}),
      ...(s.alt.trim() ? { alt: s.alt.trim() } : {}),
    })),
  };
}

/** Guess image or video from a pasted link (the POS lets the admin override it). */
export function guessKind(url: string): HeroSlideKind {
  const path = url.split(/[?#]/)[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v)$/.test(path) ? 'VIDEO' : 'IMAGE';
}

/** Move a slide one place up (-1) or down (+1). Returns the same list when it cannot move. */
export function moveSlide<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const to = index + dir;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = list.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
