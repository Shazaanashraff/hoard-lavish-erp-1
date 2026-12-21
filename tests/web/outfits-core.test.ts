import { describe, expect, it } from 'vitest';
import { OUTFIT_SEEDS, resolveOutfits, SHIRT_PHOTO, type OutfitSeed } from '../../web/lib/outfits-core';
import { DEMO_PRODUCTS } from '../../web/lib/demo-catalog';
import type { WebProduct } from '../../web/lib/types';

const seed = (over: Partial<OutfitSeed> = {}): OutfitSeed => ({
  id: 'x', no: '01', name: 'Test',
  shirt: { match: 'nt-linen-cotton-shirt', color: 'Mustard' }, pant: { match: 'nt-pant', color: 'Black' }, ...over,
});

describe('resolveOutfits', () => {
  it('resolves every curated outfit against the demo catalogue', () => {
    const out = resolveOutfits(DEMO_PRODUCTS);
    expect(out).toHaveLength(OUTFIT_SEEDS.length);
    for (const o of out) {
      expect(o.shirt.variants.some(v => v.color === o.shirt.color && v.stock > 0)).toBe(true);
      expect(o.pant.variants.some(v => v.color === o.pant.color && v.stock > 0)).toBe(true);
      expect(o.shirtPhoto).toBe(SHIRT_PHOTO[o.shirt.color.toLowerCase()]);
    }
  });

  it('picks exactly one feature outfit', () => {
    const out = resolveOutfits(DEMO_PRODUCTS);
    expect(out.filter(o => o.feature)).toHaveLength(1);
    expect(out.find(o => o.feature)!.id).toBe('o7');
  });

  it('falls back to the last outfit as the feature when none is flagged', () => {
    const out = resolveOutfits(DEMO_PRODUCTS, [seed({ id: 'a' }), seed({ id: 'b', no: '02' })]);
    expect(out.map(o => o.feature)).toEqual([false, true]);
  });

  it('never makes a lone outfit the feature', () => {
    expect(resolveOutfits(DEMO_PRODUCTS, [seed()]).map(o => o.feature)).toEqual([false]);
  });

  it('skips an outfit whose product is not published', () => {
    expect(resolveOutfits(DEMO_PRODUCTS, [seed({ pant: { match: 'no-such-pant', color: 'Black' } })])).toEqual([]);
    const withoutShirt = DEMO_PRODUCTS.filter(p => p.slug !== 'nt-linen-cotton-shirt');
    expect(resolveOutfits(withoutShirt, [seed()])).toEqual([]);
  });

  it('skips an outfit when the colour does not exist (no silent swap)', () => {
    expect(resolveOutfits(DEMO_PRODUCTS, [seed({ pant: { match: 'nt-pant', color: 'Purple' } })])).toEqual([]);
  });

  it('skips an outfit with no shirt photo unless a cutout is given', () => {
    const nt = DEMO_PRODUCTS.find(p => p.slug === 'nt-linen-cotton-shirt')!;
    const shirt: WebProduct = {
      ...nt, colors: [...nt.colors, 'Teal'],
      variants: [...nt.variants, { productId: 'v-teal', name: 'NT', color: 'Teal', size: 'M', price: 5950, stock: 3 }],
    };
    const products = [shirt, ...DEMO_PRODUCTS.filter(p => p.slug !== nt.slug)];
    const s = seed({ shirt: { match: nt.slug, color: 'Teal' } });
    expect(resolveOutfits(products, [s])).toEqual([]);
    expect(resolveOutfits(products, [{ ...s, cutout: '/models/teal.png' }])[0].cutout).toBe('/models/teal.png');
  });

  it('skips an outfit when a piece is sold out in that colour', () => {
    const sold = DEMO_PRODUCTS.map(p => (p.slug === 'nt-pant'
      ? { ...p, variants: p.variants.map(v => (v.color === 'Black' ? { ...v, stock: 0 } : v)) }
      : p));
    expect(resolveOutfits(sold, [seed()])).toEqual([]);
    expect(resolveOutfits(sold, [seed({ pant: { match: 'nt-pant', color: 'Navy' } })])).toHaveLength(1);
  });

  it('matches by exact title when the slug differs', () => {
    const renamed = DEMO_PRODUCTS.map(p => (p.slug === 'nt-pant' ? { ...p, slug: 'something-else' } : p));
    expect(resolveOutfits(renamed, [seed()])).toHaveLength(1);
  });
});
