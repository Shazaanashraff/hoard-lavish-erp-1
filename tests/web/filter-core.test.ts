import { describe, expect, it } from 'vitest';
import { applyFilters, filterOptions, NO_FILTERS, activeCount } from '../../web/lib/filter-core';
import type { WebProduct } from '../../web/lib/types';

const product = (id: string, minPrice: number, variants: Array<[string, string, number]>): WebProduct => ({
  id, slug: id, title: id, section: 'CLOTHING', description: '', details: {}, urgencyLeft: null, compareAtPrice: null,
  variants: variants.map(([color, size, stock], i) => ({ productId: `${id}-${i}`, name: id, color, size, price: minPrice, stock })),
  media: [], colors: [...new Set(variants.map(v => v[0]))], sizes: [...new Set(variants.map(v => v[1]))],
  minPrice, maxPrice: minPrice, totalStock: variants.reduce((s, v) => s + v[2], 0),
});

const shirt = product('shirt', 5950, [['Black', 'M', 2], ['Black', 'L', 0], ['Olive', 'L', 3]]);
const tee = product('tee', 3450, [['Black', 'S', 0], ['Ecru', 'XL', 1]]);
const pant = product('pant', 6200, [['Navy', '32', 4]]);

describe('collection filters', () => {
  it('offers sizes in wearing order, colours by use and only bands in use', () => {
    const o = filterOptions([shirt, tee, pant]);
    expect(o.sizes).toEqual(['S', 'M', 'L', 'XL', '32']);
    expect(o.colors[0]).toBe('Black');
    expect(o.bands.map(b => b.id)).toEqual(['u4', '4-6', '6-8']);
  });
  it('matches size and colour on the same variant, and stock when asked', () => {
    const all = [shirt, tee, pant];
    expect(applyFilters(all, { ...NO_FILTERS, sizes: ['L'], colors: ['Black'] }).map(p => p.id)).toEqual(['shirt']);
    expect(applyFilters(all, { ...NO_FILTERS, sizes: ['L'], colors: ['Black'], inStock: true })).toEqual([]);
    expect(applyFilters(all, { ...NO_FILTERS, sizes: ['S'], inStock: true })).toEqual([]);
    expect(applyFilters(all, { ...NO_FILTERS, bands: ['u4', '6-8'] }).map(p => p.id)).toEqual(['tee', 'pant']);
    expect(applyFilters(all, NO_FILTERS)).toHaveLength(3);
    expect(activeCount({ sizes: ['M'], colors: [], bands: ['u4'], inStock: true })).toBe(3);
  });
});
