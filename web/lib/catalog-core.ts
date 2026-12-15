/**
 * Pure catalogue rules (no I/O), shared by the data layer and unit tests.
 * See docs/ecommerce/03-ARCHITECTURE.md §3.
 */
import type { WebMedia, WebProduct, WebSection, WebVariant } from './types';

export interface GroupRow {
  id: string;
  slug: string;
  title: string;
  section: WebSection;
  description: string;
  details: Record<string, unknown> | null;
  web_price: number | string | null;
  compare_at_price: number | string | null;
  sort: number;
}

export interface VariantRow {
  product_id: string;
  group_id: string;
  web_price: number | string | null;
  sort: number;
  products: {
    name: string;
    price: number | string;
    color: string | null;
    size: string | null;
  } | null;
}

export interface MediaRow {
  id: string;
  group_id: string;
  color: string | null;
  kind: 'VIDEO' | 'IMAGE';
  url: string;
  poster_url: string | null;
  alt: string;
  position: number;
}

const num = (v: number | string | null | undefined): number | null =>
  v === null || v === undefined || v === '' ? null : Number(v);

/** Website price: variant override → group override → POS price. */
export function resolvePrice(variantWebPrice: number | null, groupWebPrice: number | null, posPrice: number): number {
  if (variantWebPrice !== null && variantWebPrice >= 0) return variantWebPrice;
  if (groupWebPrice !== null && groupWebPrice >= 0) return groupWebPrice;
  return posPrice;
}

/** Common clothing sizes in shop order; anything else (32, 34, Free Size) sorts after, numerically. */
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL'];
export function compareSizes(a: string, b: string): number {
  const ia = SIZE_ORDER.indexOf(a.toUpperCase());
  const ib = SIZE_ORDER.indexOf(b.toUpperCase());
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return a.localeCompare(b);
}

/** Stock label rule (decision C8): show the count only at or below the threshold. */
export function stockLabel(stock: number, threshold: number): string | null {
  if (stock <= 0) return 'Sold out';
  if (stock <= threshold) return `Only ${stock} left`;
  return null;
}

export function buildProduct(
  group: GroupRow,
  variants: VariantRow[],
  media: MediaRow[],
  stockByProduct: Map<string, number>,
): WebProduct | null {
  const groupPrice = num(group.web_price);
  const vs: WebVariant[] = variants
    .filter(v => v.group_id === group.id && v.products)
    .sort((a, b) => a.sort - b.sort)
    .map(v => ({
      productId: v.product_id,
      name: v.products!.name,
      color: (v.products!.color ?? '').trim(),
      size: (v.products!.size ?? '').trim(),
      price: resolvePrice(num(v.web_price), groupPrice, Number(v.products!.price)),
      stock: stockByProduct.get(v.product_id) ?? 0,
    }));
  if (vs.length === 0) return null;

  const ms: WebMedia[] = media
    .filter(m => m.group_id === group.id)
    .sort((a, b) => a.position - b.position)
    .map(m => ({
      id: m.id,
      color: m.color,
      kind: m.kind,
      url: m.url,
      posterUrl: m.poster_url,
      alt: m.alt,
      position: m.position,
    }));

  const prices = vs.map(v => v.price);
  const colors = [...new Set(vs.map(v => v.color).filter(Boolean))];
  const sizes = [...new Set(vs.map(v => v.size).filter(Boolean))].sort(compareSizes);

  return {
    id: group.id,
    slug: group.slug,
    title: group.title,
    section: group.section,
    description: group.description,
    details: group.details ?? {},
    compareAtPrice: num(group.compare_at_price),
    variants: vs,
    media: ms,
    colors,
    sizes,
    minPrice: Math.min(...prices),
    maxPrice: Math.max(...prices),
    totalStock: vs.reduce((s, v) => s + Math.max(0, v.stock), 0),
  };
}
