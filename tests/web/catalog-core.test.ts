import { describe, expect, it } from 'vitest';
import { availabilityLabel, buildProduct, compareSizes, parseUrgencyLeft, resolvePrice, stockLabel, type GroupRow, type VariantRow } from '../../web/lib/catalog-core';

const group: GroupRow = {
  id: 'g1', slug: 'nt-relax-pant', title: 'Nt Relax Pant', section: 'CLOTHING', description: '',
  details: null, web_price: null, compare_at_price: null, sort: 0,
};
const variant = (id: string, color: string, size: string, price: number, webPrice: number | null = null): VariantRow => ({
  product_id: id, group_id: 'g1', web_price: webPrice, sort: 0,
  products: { name: `NT RELAX PANT — ${color} / ${size}`, price, color, size },
});

describe('web catalogue rules', () => {
  it('prices: variant override, then group override, then POS price', () => {
    expect(resolvePrice(null, null, 5790)).toBe(5790);
    expect(resolvePrice(null, 5990, 5790)).toBe(5990);
    expect(resolvePrice(6200, 5990, 5790)).toBe(6200);
  });

  it('sorts letter sizes in shop order, then numbers', () => {
    expect(['XL', 'S', '34', 'M', '30', 'Free Size'].sort(compareSizes)).toEqual(['S', 'M', 'XL', '30', '34', 'Free Size']);
  });

  it('shows the stock count only at or below the threshold (C8)', () => {
    expect(stockLabel(0, 5)).toBe('Sold out');
    expect(stockLabel(3, 5)).toBe('Only 3 left');
    expect(stockLabel(5, 5)).toBe('Only 5 left');
    expect(stockLabel(6, 5)).toBeNull();
  });

  it('builds one product from its POS variants with stock from the fulfilment branch', () => {
    const p = buildProduct(group, [variant('a', 'Black', '32', 5790), variant('b', 'Black', '30', 5790), variant('c', 'Beige', '32', 5790, 4990)], [],
      new Map([['a', 4], ['b', 0]]));
    expect(p).not.toBeNull();
    expect(p!.colors).toEqual(['Black', 'Beige']);
    expect(p!.sizes).toEqual(['30', '32']);
    expect(p!.minPrice).toBe(4990);
    expect(p!.maxPrice).toBe(5790);
    expect(p!.totalStock).toBe(4);
    expect(p!.variants.find(v => v.productId === 'c')!.stock).toBe(0);
  });

  it('drops a product with no published variants', () => {
    expect(buildProduct(group, [], [], new Map())).toBeNull();
  });

  describe('"only N left" set by the admin', () => {
    it('accepts a whole number 1–99 and nothing else', () => {
      expect(parseUrgencyLeft(3)).toBe(3);
      expect(parseUrgencyLeft('7')).toBe(7);
      expect(parseUrgencyLeft(99)).toBe(99);
      for (const bad of [0, -2, 100, 120, 2.5, '', ' ', 'abc', null, undefined, NaN, {}, true]) expect(parseUrgencyLeft(bad)).toBeNull();
    });

    it('shows the number as typed while the product is in stock', () => {
      expect(availabilityLabel(20, 5, 3)).toBe('Only 3 left');
      expect(availabilityLabel(2, 5, 7)).toBe('Only 7 left');
      expect(availabilityLabel(1, 5, 1)).toBe('Only 1 left');
    });

    it('never hides a sold-out product behind the number', () => {
      expect(availabilityLabel(0, 5, 3)).toBe('Sold out');
      expect(availabilityLabel(-1, 5, 3)).toBe('Sold out');
    });

    it('falls back to the normal low-stock rule when no number is set', () => {
      expect(availabilityLabel(20, 5, null)).toBeNull();
      expect(availabilityLabel(4, 5, null)).toBe('Only 4 left');
      expect(availabilityLabel(0, 5, null)).toBe('Sold out');
    });

    it('is read from the group details when the product is built', () => {
      const withNumber = buildProduct({ ...group, details: { urgencyLeft: 4 } }, [variant('a', 'Black', '32', 5790)], [], new Map([['a', 30]]));
      expect(withNumber!.urgencyLeft).toBe(4);
      const junk = buildProduct({ ...group, details: { urgencyLeft: 'lots' } }, [variant('a', 'Black', '32', 5790)], [], new Map([['a', 30]]));
      expect(junk!.urgencyLeft).toBeNull();
      const none = buildProduct(group, [variant('a', 'Black', '32', 5790)], [], new Map([['a', 30]]));
      expect(none!.urgencyLeft).toBeNull();
    });
  });
});
