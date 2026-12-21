import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HERO_TEXT, HERO_MAX_SLIDES, clampInterval, guessKind, heroToData, isLocalMediaPath, isSafeMediaUrl, moveSlide, normalizeHero, safeLink, validateHero,
  type HomeHero,
} from '../../web/lib/hero-core';

const img = (url: string) => ({ kind: 'IMAGE' as const, url, posterUrl: null, alt: '' });
const hero = (over: Partial<HomeHero> = {}): HomeHero => ({
  title: 'Linen | for the heat', body: 'Easy fits', ctaLabel: 'Shop', ctaHref: '/collections', slides: [], intervalSec: 6, ...over,
});

describe('hero: links', () => {
  it('allows only https media links', () => {
    expect(isSafeMediaUrl('https://media.hoardlavish.com/hero/a.jpg')).toBe(true);
    for (const bad of ['http://x.com/a.jpg', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '//x.com/a.jpg', 'https://x .com/a', '', '   ', null, 5]) {
      expect(isSafeMediaUrl(bad)).toBe(false);
    }
    expect(isSafeMediaUrl(`https://x.com/${'a'.repeat(2000)}`)).toBe(false);
  });

  it('button link: a site path or https, otherwise the fallback', () => {
    expect(safeLink('/collections/linen', '/x')).toBe('/collections/linen');
    expect(safeLink('https://hoardlavish.com/offers', '/x')).toBe('https://hoardlavish.com/offers');
    for (const bad of ['//evil.com', 'javascript:alert(1)', 'collections', 'http://a.com', '/has space', 42, undefined]) expect(safeLink(bad, '/x')).toBe('/x');
  });
});

describe('hero: reading what is in the database', () => {
  it('empty or junk data gives the built-in text and no slides', () => {
    for (const raw of [null, undefined, 'x', 5, [], {}]) {
      const h = normalizeHero(raw);
      expect(h.title).toBe(DEFAULT_HERO_TEXT.title);
      expect(h.ctaHref).toBe(DEFAULT_HERO_TEXT.ctaHref);
      expect(h.slides).toEqual([]);
      expect(h.intervalSec).toBe(6);
    }
  });

  it('keeps valid slides in order, drops invalid ones and caps at six', () => {
    const slides = [
      { kind: 'IMAGE', url: 'https://a.com/1.jpg', alt: ' front ' },
      { kind: 'VIDEO', url: 'https://a.com/2.mp4', posterUrl: 'https://a.com/2.jpg' },
      { kind: 'IMAGE', url: 'http://a.com/insecure.jpg' },
      { kind: 'IMAGE', url: 'javascript:1' },
      null,
      ...[3, 4, 5, 6, 7, 8].map(n => ({ kind: 'IMAGE', url: `https://a.com/${n}.jpg` })),
    ];
    const h = normalizeHero({ slides });
    expect(h.slides).toHaveLength(HERO_MAX_SLIDES);
    expect(h.slides[0]).toEqual({ kind: 'IMAGE', url: 'https://a.com/1.jpg', posterUrl: null, alt: 'front' });
    expect(h.slides[1]).toEqual({ kind: 'VIDEO', url: 'https://a.com/2.mp4', posterUrl: 'https://a.com/2.jpg', alt: '' });
    expect(h.slides[2].url).toBe('https://a.com/3.jpg');
  });

  it('an unknown kind is treated as an image, and an image never carries a poster', () => {
    const h = normalizeHero({ slides: [{ kind: 'GIF', url: 'https://a.com/x.gif', posterUrl: 'https://a.com/p.jpg' }] });
    expect(h.slides[0]).toMatchObject({ kind: 'IMAGE', posterUrl: null });
  });

  it('older rows with a single videoUrl / posterUrl still show', () => {
    expect(normalizeHero({ videoUrl: 'https://a.com/v.mp4', posterUrl: 'https://a.com/p.jpg' }).slides)
      .toEqual([{ kind: 'VIDEO', url: 'https://a.com/v.mp4', posterUrl: 'https://a.com/p.jpg', alt: '' }]);
    expect(normalizeHero({ posterUrl: 'https://a.com/p.jpg' }).slides).toEqual([{ kind: 'IMAGE', url: 'https://a.com/p.jpg', posterUrl: null, alt: '' }]);
  });

  it('slides win over the old keys; the deployment default is the last resort', () => {
    const h = normalizeHero({ slides: [{ kind: 'IMAGE', url: 'https://a.com/new.jpg' }], videoUrl: 'https://a.com/old.mp4' }, { videoUrl: 'https://env.com/e.mp4' });
    expect(h.slides.map(s => s.url)).toEqual(['https://a.com/new.jpg']);
    expect(normalizeHero({}, { videoUrl: 'https://env.com/e.mp4' }).slides[0].url).toBe('https://env.com/e.mp4');
  });

  it('timing: clamped to 3–20 seconds, junk becomes 6', () => {
    expect(clampInterval(1)).toBe(3);
    expect(clampInterval(99)).toBe(20);
    expect(clampInterval('8')).toBe(8);
    expect(clampInterval(7.6)).toBe(8);
    for (const bad of ['x', null, undefined, NaN, Infinity]) expect(clampInterval(bad)).toBe(6);
  });

  it('a bad button link falls back to the default', () => {
    expect(normalizeHero({ ctaHref: '//evil.com' }).ctaHref).toBe('/collections');
  });
});

describe('hero: saving', () => {
  it('accepts a banner with no slides (built-in hero) and with good slides', () => {
    expect(validateHero(hero())).toBeNull();
    expect(validateHero(hero({ slides: [img('https://a.com/1.jpg'), { kind: 'VIDEO', url: 'https://a.com/v.mp4', posterUrl: 'https://a.com/p.jpg', alt: '' }] }))).toBeNull();
  });

  it('says what is wrong in plain words', () => {
    expect(validateHero(hero({ title: '  ' }))).toMatch(/headline/);
    expect(validateHero(hero({ slides: Array.from({ length: 7 }, (_, i) => img(`https://a.com/${i}.jpg`)) }))).toMatch(/at most 6/);
    expect(validateHero(hero({ slides: [img('https://a.com/1.jpg'), img('http://a.com/2.jpg')] }))).toMatch(/Slide 2.*https/);
    expect(validateHero(hero({ slides: [{ kind: 'VIDEO', url: 'https://a.com/v.mp4', posterUrl: 'ftp://p', alt: '' }] }))).toMatch(/Slide 1.*still/);
    expect(validateHero(hero({ ctaHref: 'javascript:1' }))).toMatch(/button link/);
  });

  it('saved data reads back to the same banner', () => {
    const h = hero({
      title: ' Linen | heat ', intervalSec: 9,
      slides: [{ kind: 'IMAGE', url: 'https://a.com/1.jpg', posterUrl: null, alt: ' front ' }, { kind: 'VIDEO', url: 'https://a.com/v.mp4', posterUrl: 'https://a.com/p.jpg', alt: '' }],
    });
    const back = normalizeHero(heroToData(h));
    expect(back.title).toBe('Linen | heat');
    expect(back.intervalSec).toBe(9);
    expect(back.slides).toEqual([
      { kind: 'IMAGE', url: 'https://a.com/1.jpg', posterUrl: null, alt: 'front' },
      { kind: 'VIDEO', url: 'https://a.com/v.mp4', posterUrl: 'https://a.com/p.jpg', alt: '' },
    ]);
  });
});

describe('hero: editor helpers', () => {
  it('guesses video from the file ending, ignoring the query string', () => {
    expect(guessKind('https://a.com/x.MP4?v=2')).toBe('VIDEO');
    expect(guessKind('https://a.com/x.webm')).toBe('VIDEO');
    expect(guessKind('https://a.com/x.jpg')).toBe('IMAGE');
    expect(guessKind('https://a.com/image')).toBe('IMAGE');
  });

  it('moves a slide up or down and stops at the ends', () => {
    expect(moveSlide(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveSlide(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    const list = ['a', 'b'];
    expect(moveSlide(list, 0, -1)).toBe(list);
    expect(moveSlide(list, 1, 1)).toBe(list);
    expect(moveSlide(list, 5, -1)).toBe(list);
  });
});

describe('hero: same-site media', () => {
  it('accepts a root-relative media file but nothing else relative', () => {
    expect(isLocalMediaPath('/preview/hero.mp4')).toBe(true);
    expect(isLocalMediaPath('/preview/hero-poster.webp')).toBe(true);
    for (const bad of ['//evil.com/x.mp4', 'preview/hero.mp4', '/a/../../etc/passwd', '/a/../x.mp4', '/x.exe', '/x.mp4?a=b', 'javascript:alert(1)']) expect(isLocalMediaPath(bad)).toBe(false);
  });
  it('plays a local video slide with a local poster', () => {
    const h = normalizeHero({ slides: [{ kind: 'VIDEO', url: '/preview/hero.mp4', posterUrl: '/preview/hero-poster.webp' }] });
    expect(h.slides).toEqual([{ kind: 'VIDEO', url: '/preview/hero.mp4', posterUrl: '/preview/hero-poster.webp', alt: '' }]);
  });
});
