import { describe, expect, it } from 'vitest';
import { GOOGLE_REVIEWS, DEFAULT_BRANDS, MAX_BRANDS, MAX_TESTIMONIALS, normalizeBrands, normalizeTestimonials } from '../../web/lib/home-extras-core';

describe('normalizeBrands', () => {
  it('falls back to the shop name when nothing usable is stored', () => {
    expect(normalizeBrands(null)).toEqual(DEFAULT_BRANDS);
    expect(normalizeBrands({})).toEqual(DEFAULT_BRANDS);
    expect(normalizeBrands({ brands: 'Hoard Lavish' })).toEqual(DEFAULT_BRANDS);
    expect(normalizeBrands({ brands: ['', '   ', 5, null] })).toEqual(DEFAULT_BRANDS);
  });
  it('trims, collapses spaces and drops duplicates ignoring case', () => {
    expect(normalizeBrands({ brands: ['  Hoard   Lavish ', 'hoard lavish', 'NT', 'nt'] })).toEqual(['Hoard Lavish', 'NT']);
  });
  it('caps the list and each name', () => {
    const many = Array.from({ length: 30 }, (_, i) => `Brand ${i}`);
    expect(normalizeBrands({ brands: many })).toHaveLength(MAX_BRANDS);
    expect(normalizeBrands({ brands: ['x'.repeat(100)] })[0]).toHaveLength(40);
  });
  it('returns a fresh array, not the shared default', () => {
    const a = normalizeBrands(null);
    a.push('x');
    expect(normalizeBrands(null)).toEqual(DEFAULT_BRANDS);
  });
});

describe('normalizeTestimonials', () => {
  it('shows nothing until quotes exist', () => {
    expect(normalizeTestimonials(undefined)).toEqual([]);
    expect(normalizeTestimonials({ items: 'nope' })).toEqual([]);
  });
  it('needs both a quote and a name; place is optional', () => {
    const out = normalizeTestimonials({ items: [
      { quote: 'Great fit', name: 'A', place: ' Kandy ' },
      { quote: 'No name' },
      { name: 'No quote' },
      { quote: 'Fine', name: 'B' },
      null,
    ] });
    expect(out).toEqual([{ quote: 'Great fit', name: 'A', place: 'Kandy' }, { quote: 'Fine', name: 'B', place: '' }]);
  });
  it('caps the count and the quote length', () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ quote: `q${i}`, name: `n${i}` }));
    expect(normalizeTestimonials({ items })).toHaveLength(MAX_TESTIMONIALS);
    expect(normalizeTestimonials({ items: [{ quote: 'q'.repeat(999), name: 'n' }] })[0].quote).toHaveLength(260);
  });
});

describe('GOOGLE_REVIEWS', () => {
  it('are valid quotes that survive the same cleaning as owner-entered ones', () => {
    expect(normalizeTestimonials({ items: GOOGLE_REVIEWS })).toEqual(GOOGLE_REVIEWS);
    expect(GOOGLE_REVIEWS.every(r => r.place === 'Google review')).toBe(true);
  });
});
