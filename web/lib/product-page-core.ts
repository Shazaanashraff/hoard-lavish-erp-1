/**
 * Pure rules for a website product page as the POS edits it (no I/O): the page's text and prices, its
 * "Details and care" rows, its photos per colour, and the categories (web_collections) it sits in.
 * Used by the POS editor (components/Website/ProductPageEditor.tsx, CategoriesTab.tsx), its database layer
 * (services/db/web.ts) and the store's product page (`displayDetails`). Tests: tests/web/product-page-core.test.ts.
 */
import { isSafeMediaUrl } from './hero-core';

export type PageSection = 'CLOTHING' | 'ACCESSORIES' | 'BUNDLES' | 'GIFT_CARDS';

export const PAGE_SECTIONS: { id: PageSection; label: string }[] = [
  { id: 'CLOTHING', label: 'Clothing' },
  { id: 'ACCESSORIES', label: 'Accessories' },
  { id: 'BUNDLES', label: 'Bundles' },
  { id: 'GIFT_CARDS', label: 'Gift cards' },
];

export interface DetailRow {
  label: string;
  value: string;
}

export interface PageFields {
  title: string;
  slug: string;
  section: PageSection;
  description: string;
  /** null = use the POS price of each colour/size */
  webPrice: number | null;
  /** The old price shown struck through; null = none */
  compareAtPrice: number | null;
  sort: number;
  isPublished: boolean;
  details: DetailRow[];
}

export interface PageMedia {
  /** Missing for a photo added in this edit (not saved yet) */
  id?: string;
  /** null = shown for every colour */
  color: string | null;
  kind: 'IMAGE' | 'VIDEO';
  url: string;
  posterUrl: string | null;
  alt: string;
}

export interface CategoryFields {
  id?: string;
  title: string;
  slug: string;
  description: string;
  imageUrl: string | null;
  isPublished: boolean;
  showInMenu: boolean;
  sort: number;
}

export const MAX_TITLE = 120;
export const MAX_DESCRIPTION = 4000;
export const MAX_DETAIL_ROWS = 12;
export const MAX_DETAIL_LABEL = 40;
export const MAX_DETAIL_VALUE = 300;
export const MAX_ALT = 160;
export const MAX_IMAGES_PER_COLOUR = 8;
export const MAX_VIDEOS_PER_COLOUR = 1;

/**
 * Keys in `details` that are settings, not "Details and care" rows. They are kept when the rows are saved and
 * never shown to shoppers. `urgencyLeft` is the "Only N left" number (Products tab).
 */
export const SETTING_DETAIL_KEYS = ['urgencyLeft'] as const;
const isSettingKey = (k: string) => (SETTING_DETAIL_KEYS as readonly string[]).includes(k) || k.startsWith('_');

/** The rows a shopper sees under "Details and care", in stored order. Settings and empty values are left out. */
export function displayDetails(details: unknown): DetailRow[] {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];
  const out: DetailRow[] = [];
  for (const [k, v] of Object.entries(details as Record<string, unknown>)) {
    if (isSettingKey(k)) continue;
    if (typeof v !== 'string' && typeof v !== 'number') continue;
    const label = k.trim();
    const value = String(v).trim();
    if (label && value) out.push({ label, value });
  }
  return out;
}

/** The new `details` object: every setting from `existing` kept, then the rows (blank rows dropped). */
export function detailsWithRows(existing: unknown, rows: DetailRow[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
    for (const [k, v] of Object.entries(existing as Record<string, unknown>)) if (isSettingKey(k)) out[k] = v;
  }
  for (const r of rows) {
    const label = r.label.trim();
    const value = r.value.trim();
    if (label && value && !isSettingKey(label)) out[label] = value;
  }
  return out;
}

/** "NT Relax Pant (Black)" -> "nt-relax-pant-black". Same shape the database gives new pages. */
export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/** A problem with a page or category address in plain words, or null. */
export function slugProblem(slug: string): string | null {
  if (!slug) return 'Add a web address for this page, like nt-relax-pant.';
  if (slug.length > 80) return 'Keep the web address under 80 characters.';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return 'The web address can only use small letters, numbers and dashes, like nt-relax-pant.';
  return null;
}

/** "5,950" / "Rs 5950" / "" -> 5950 / 5950 / null. Junk -> NaN so the form can say so. */
export function parsePrice(v: string): number | null {
  const s = v.replace(/rs\.?/i, '').replace(/[,\s]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** A problem with the page in plain words, or null. */
export function pageProblem(p: PageFields): string | null {
  const title = p.title.trim();
  if (!title) return 'Give the page a name.';
  if (title.length > MAX_TITLE) return `Keep the name under ${MAX_TITLE} characters.`;
  const s = slugProblem(p.slug);
  if (s) return s;
  if (!PAGE_SECTIONS.some(x => x.id === p.section)) return 'Pick a section.';
  if (p.description.length > MAX_DESCRIPTION) return `Keep the description under ${MAX_DESCRIPTION} characters.`;
  for (const [n, label] of [[p.webPrice, 'website price'], [p.compareAtPrice, 'old price']] as const) {
    if (n === null) continue;
    if (!Number.isFinite(n) || n <= 0) return `Enter the ${label} as a number above 0, or leave it empty.`;
    if (n > 10_000_000) return `The ${label} looks too big.`;
  }
  if (p.compareAtPrice !== null && p.webPrice !== null && p.compareAtPrice <= p.webPrice) {
    return 'The old price should be higher than the website price, or leave it empty.';
  }
  if (!Number.isInteger(p.sort) || p.sort < 0 || p.sort > 9999) return 'Order should be a whole number from 0 to 9999.';
  const rows = p.details.filter(r => r.label.trim() || r.value.trim());
  if (rows.length > MAX_DETAIL_ROWS) return `Use at most ${MAX_DETAIL_ROWS} detail rows.`;
  const seen = new Set<string>();
  for (const r of rows) {
    const label = r.label.trim();
    if (!label || !r.value.trim()) return 'Each detail row needs both a label (like Fabric) and a value.';
    if (label.length > MAX_DETAIL_LABEL) return `Keep detail labels under ${MAX_DETAIL_LABEL} characters.`;
    if (r.value.trim().length > MAX_DETAIL_VALUE) return `Keep each detail under ${MAX_DETAIL_VALUE} characters.`;
    if (isSettingKey(label)) return `“${label}” can't be used as a detail label.`;
    const key = label.toLowerCase();
    if (seen.has(key)) return `“${label}” is listed twice.`;
    seen.add(key);
  }
  return null;
}

/** A problem with the page's photos and videos in plain words, or null. */
export function mediaProblem(list: PageMedia[]): string | null {
  const counts = new Map<string, { img: number; vid: number }>();
  for (const m of list) {
    if (!isSafeMediaUrl(m.url)) return 'Every photo needs an https link.';
    if (m.posterUrl && !isSafeMediaUrl(m.posterUrl)) return 'A video cover picture needs an https link.';
    if (m.alt.length > MAX_ALT) return `Keep each photo description under ${MAX_ALT} characters.`;
    const key = m.color ?? '';
    const c = counts.get(key) ?? { img: 0, vid: 0 };
    if (m.kind === 'VIDEO') c.vid += 1; else c.img += 1;
    counts.set(key, c);
    const name = m.color ? `the ${m.color} colour` : 'all colours';
    if (c.img > MAX_IMAGES_PER_COLOUR) return `Use at most ${MAX_IMAGES_PER_COLOUR} photos for ${name}.`;
    if (c.vid > MAX_VIDEOS_PER_COLOUR) return `Use at most one video for ${name}.`;
  }
  return null;
}

/** Positions to store: in list order within each colour, starting at 0. */
export function mediaPositions(list: PageMedia[]): number[] {
  const next = new Map<string, number>();
  return list.map(m => {
    const key = m.color ?? '';
    const n = next.get(key) ?? 0;
    next.set(key, n + 1);
    return n;
  });
}

/** Move the item at `i` one place up (-1) or down (+1) among items of the same colour. */
export function moveMedia(list: PageMedia[], i: number, dir: -1 | 1): PageMedia[] {
  const key = list[i]?.color ?? null;
  if (i < 0 || i >= list.length) return list;
  let j = i + dir;
  while (j >= 0 && j < list.length && (list[j].color ?? null) !== key) j += dir;
  if (j < 0 || j >= list.length) return list;
  const next = list.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** A problem with a category in plain words, or null. */
export function categoryProblem(c: CategoryFields): string | null {
  const title = c.title.trim();
  if (!title) return 'Give the category a name.';
  if (title.length > 60) return 'Keep the category name under 60 characters.';
  const s = slugProblem(c.slug);
  if (s) return s;
  if (c.description.length > 500) return 'Keep the category text under 500 characters.';
  if (c.imageUrl && !isSafeMediaUrl(c.imageUrl)) return 'The category picture needs an https link.';
  if (!Number.isInteger(c.sort) || c.sort < 0 || c.sort > 9999) return 'Order should be a whole number from 0 to 9999.';
  return null;
}

/** Postgres unique-violation on a slug -> words for the owner; anything else -> null. */
export function duplicateSlugMessage(err: unknown, what: 'page' | 'category'): string | null {
  const e = err as { code?: string; message?: string } | null;
  if (e?.code === '23505' && /slug/i.test(e.message ?? '')) {
    return `Another ${what} already uses that web address. Change it a little, like adding -2.`;
  }
  return null;
}
