/**
 * Collection filters (decision E6: size, colour, price, in stock). Pure functions, so the page and the unit tests share them.
 * A product matches when it has at least one variant that fits every chosen size and colour (and is in stock when asked),
 * and its lowest price falls in one of the chosen price bands. Within one group the choices are OR; across groups, AND.
 */
import type { WebProduct } from './types';

export interface Filters { sizes: string[]; colors: string[]; bands: string[]; inStock: boolean }
export const NO_FILTERS: Filters = { sizes: [], colors: [], bands: [], inStock: false };

export interface PriceBand { id: string; label: string; min: number; max: number }
export const PRICE_BANDS: PriceBand[] = [
  { id: 'u4', label: 'Under Rs 4,000', min: 0, max: 4000 },
  { id: '4-6', label: 'Rs 4,000 to 6,000', min: 4000, max: 6000 },
  { id: '6-8', label: 'Rs 6,000 to 8,000', min: 6000, max: 8000 },
  { id: 'o8', label: 'Rs 8,000 and up', min: 8000, max: Infinity },
];

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '3XL', '4XL'];
const sizeRank = (s: string) => {
  const i = SIZE_ORDER.indexOf(s.toUpperCase());
  if (i >= 0) return i;
  const n = parseFloat(s);
  return Number.isFinite(n) ? 100 + n : 1000;
};

/** The choices worth offering for these products: sizes in wearing order, colours by how often they appear, bands in use. */
export function filterOptions(products: WebProduct[]) {
  const sizes = new Set<string>();
  const colorCount = new Map<string, number>();
  for (const p of products) {
    for (const v of p.variants) if (v.size) sizes.add(v.size);
    for (const c of p.colors) colorCount.set(c, (colorCount.get(c) ?? 0) + 1);
  }
  return {
    sizes: [...sizes].sort((a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b)),
    colors: [...colorCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c),
    bands: PRICE_BANDS.filter(b => products.some(p => p.minPrice >= b.min && p.minPrice < b.max)),
  };
}

export function applyFilters(products: WebProduct[], f: Filters): WebProduct[] {
  const bands = PRICE_BANDS.filter(b => f.bands.includes(b.id));
  return products.filter(p => {
    if (bands.length && !bands.some(b => p.minPrice >= b.min && p.minPrice < b.max)) return false;
    if (!f.sizes.length && !f.colors.length && !f.inStock) return true;
    return p.variants.some(v =>
      (!f.sizes.length || f.sizes.includes(v.size)) &&
      (!f.colors.length || f.colors.includes(v.color)) &&
      (!f.inStock || v.stock > 0));
  });
}

export const activeCount = (f: Filters) => f.sizes.length + f.colors.length + f.bands.length + (f.inStock ? 1 : 0);
