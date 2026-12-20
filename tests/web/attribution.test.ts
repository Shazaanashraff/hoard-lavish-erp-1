import { describe, expect, it } from 'vitest';
import { chooseLastTouch, classifyTouch } from '../../web/lib/attribution';

const NOW = new Date('2026-12-13T10:00:00Z');

describe('visit source classification', () => {
  it('Meta ad with our UTM scheme', () => {
    const t = classifyTouch('https://hoardlavish.com/products/x?utm_source=meta&utm_medium=paid_social&utm_campaign=HL_Sales&utm_content=Reel1&hl_ad=1203', 'https://l.instagram.com/', NOW);
    expect(t).toMatchObject({ source: 'meta_ads', medium: 'paid_social', campaign: 'HL_Sales', content: 'Reel1', adId: '1203', landingPath: '/products/x' });
  });
  it('organic Instagram post via a tracked link', () => {
    expect(classifyTouch('https://hoardlavish.com/?utm_source=instagram&utm_medium=organic_social&utm_campaign=post_1212', '', NOW))
      .toMatchObject({ source: 'instagram', medium: 'organic_social', campaign: 'post_1212' });
  });
  it('Google search (brand searches are split out later with Search Console)', () => {
    expect(classifyTouch('https://hoardlavish.com/', 'https://www.google.com/', NOW)).toMatchObject({ source: 'google', medium: 'organic_search' });
  });
  it('typed URL is direct', () => {
    expect(classifyTouch('https://hoardlavish.com/', '', NOW)).toMatchObject({ source: 'direct', medium: 'none' });
  });
  it('fbclid without UTMs cannot tell ad from organic', () => {
    expect(classifyTouch('https://hoardlavish.com/?fbclid=abc', 'https://m.facebook.com/', NOW)).toMatchObject({ source: 'facebook', medium: 'social_unknown' });
  });
  it('Instagram referrer without UTMs is organic social', () => {
    expect(classifyTouch('https://hoardlavish.com/', 'https://www.instagram.com/', NOW)).toMatchObject({ source: 'instagram', medium: 'organic_social' });
  });
});

describe('last non-direct touch (M6)', () => {
  const ad = classifyTouch('https://hoardlavish.com/?utm_source=meta&utm_medium=paid_social&hl_ad=1', '', new Date('2026-12-10T10:00:00Z'));
  it('a direct return within 7 days keeps the ad', () => {
    expect(chooseLastTouch(ad, classifyTouch('https://hoardlavish.com/', '', NOW)).source).toBe('meta_ads');
  });
  it('a direct return after 7 days is direct', () => {
    expect(chooseLastTouch(ad, classifyTouch('https://hoardlavish.com/', '', new Date('2026-12-20T10:00:00Z'))).source).toBe('direct');
  });
  it('a new campaign replaces the old one', () => {
    expect(chooseLastTouch(ad, classifyTouch('https://hoardlavish.com/', 'https://www.google.com/', NOW)).source).toBe('google');
  });
});
