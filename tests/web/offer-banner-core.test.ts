import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OFFER_BANNER, OFFER_CTA_MAX, OFFER_STOCK_IMAGES, normalizeOfferBanner, offerBannerPlacement, offerIdFromPlacement, pickHomeOffers, stockImageFor, validateOfferBanner,
} from '../../web/lib/offer-banner-core';

describe('normalizeOfferBanner', () => {
  it('falls back to the defaults for nothing or junk', () => {
    expect(normalizeOfferBanner(null)).toEqual(DEFAULT_OFFER_BANNER);
    expect(normalizeOfferBanner('x')).toEqual(DEFAULT_OFFER_BANNER);
    expect(normalizeOfferBanner({})).toEqual(DEFAULT_OFFER_BANNER);
  });
  it('keeps a hidden banner hidden and trims the button text', () => {
    const b = normalizeOfferBanner({ show: false, ctaLabel: '  Shop the deal  ' });
    expect(b.show).toBe(false);
    expect(b.ctaLabel).toBe('Shop the deal');
  });
  it('cuts a long button text and drops anything but https pictures', () => {
    expect(normalizeOfferBanner({ ctaLabel: 'x'.repeat(80) }).ctaLabel).toHaveLength(OFFER_CTA_MAX);
    expect(normalizeOfferBanner({ imageUrl: 'http://a.com/x.jpg' }).imageUrl).toBeNull();
    expect(normalizeOfferBanner({ imageUrl: 'javascript:alert(1)' }).imageUrl).toBeNull();
    expect(normalizeOfferBanner({ imageUrl: 'https://cdn.example.com/a.webp' }).imageUrl).toBe('https://cdn.example.com/a.webp');
  });
});

describe('validateOfferBanner', () => {
  it('accepts the defaults and refuses a long button text', () => {
    expect(validateOfferBanner(DEFAULT_OFFER_BANNER)).toBeNull();
    expect(validateOfferBanner({ ...DEFAULT_OFFER_BANNER, ctaLabel: 'y'.repeat(OFFER_CTA_MAX + 1) })).toMatch(/at most/);
  });
});

describe('placement', () => {
  it('round-trips an offer id', () => {
    expect(offerIdFromPlacement(offerBannerPlacement('abc-1'))).toBe('abc-1');
    expect(offerIdFromPlacement('home_hero')).toBeNull();
    expect(offerIdFromPlacement('offer:')).toBeNull();
  });
});

describe('pickHomeOffers', () => {
  const offers = [{ id: 'a', priority: 1 }, { id: 'b', priority: 5 }, { id: 'c', priority: 3 }, { id: 'd', priority: 2 }];
  it('shows offers by default, best priority first, at most three', () => {
    expect(pickHomeOffers(offers, new Map()).map(o => o.id)).toEqual(['b', 'c', 'd']);
  });
  it('leaves out offers the admin switched off', () => {
    const banners = new Map([['b', { ...DEFAULT_OFFER_BANNER, show: false }]]);
    expect(pickHomeOffers(offers, banners).map(o => o.id)).toEqual(['c', 'd', 'a']);
  });
});

describe('stockImageFor', () => {
  it('gives the same picture to the same offer every time, always one of the stock set', () => {
    const a = stockImageFor('9f3c-offer-1');
    expect(stockImageFor('9f3c-offer-1')).toBe(a);
    expect(OFFER_STOCK_IMAGES).toContain(a);
    expect(OFFER_STOCK_IMAGES.every(i => i.src.startsWith('/offers/') && i.alt.length > 0)).toBe(true);
  });
});
