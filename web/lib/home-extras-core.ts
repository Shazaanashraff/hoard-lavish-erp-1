/**
 * Pure rules for two small Home blocks that the shop owner will edit in the POS later. No I/O and no imports, so the
 * store, the POS editor and the unit tests can all use this one file (same idea as hero-core.ts).
 *
 * Stored in `web_content_blocks` (placement is free text):
 *   'home_strip'    -> data `{ brands: string[] }`            the brand names in the endless strip under the hero
 *   'testimonials'  -> data `{ items: [{ quote, name, place }] }`   the floating quotes above the footer
 */
export const DEFAULT_BRANDS = ['Hoard Lavish'];
export const MAX_BRANDS = 12;
export const MAX_TESTIMONIALS = 12;

const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Brand names for the strip: trimmed, de-duplicated (ignoring case), at most 12; falls back to the shop's own name. */
export function normalizeBrands(data: unknown): string[] {
  const raw = (data as { brands?: unknown } | null | undefined)?.brands;
  const out: string[] = [];
  if (Array.isArray(raw)) {
    for (const b of raw) {
      const name = clean(b, 40);
      if (name && !out.some(x => x.toLowerCase() === name.toLowerCase())) out.push(name);
      if (out.length >= MAX_BRANDS) break;
    }
  }
  return out.length ? out : [...DEFAULT_BRANDS];
}

export interface Testimonial {
  quote: string;
  name: string;
  /** Town or city, optional. */
  place: string;
}

/**
 * Real public Google reviews of the shop (Google Maps listing "Hoard Lavish", 4.7 from 70 reviews, read 2026-12-21; the
 * public view only shows these five). Shown until the owner adds his own quotes; `place` says where they come from.
 */
export const GOOGLE_RATING = { score: '4.7', count: 70 };
export const GOOGLE_REVIEWS: Testimonial[] = [
  { quote: 'Their trousers are Excellent quality with a great fit. The fabric feels durable and comfortable, and the stitching is neat and well finished. There is a good variety of styles and sizes. I’m gonna buy again', name: 'Damian Fonseka', place: 'Google review' },
  { quote: 'Perfectly worth the price, with friendly customer service. They also have Cuban shirts! Give them a try and thank me later. Their black and sage green chinos are my favourites now', name: 'Vikneshwaran Vithushan', place: 'Google review' },
  { quote: 'I ordered these trousers for my husband and he absolutely loves them. The fit is perfect, the fabric feels comfortable, and the stitching is very neat. The delivery was fast too. Highly recommend!', name: 'Lakshitha Beddage', place: 'Google review' },
  { quote: 'I recently bought a t-shirt from Hoard Lavish and noticed a stain on it. When I went back to the store and explained the issue, they didn’t hesitate for a second they immediately replaced it without any hassle.', name: 'Ammar Zufar', place: 'Google review' },
  { quote: 'Best customer service and quality clothes', name: 'tharindu perera', place: 'Google review' },
];

/** Customer quotes: a quote and a name are required, everything else is trimmed. Empty list = the section is not shown. */
export function normalizeTestimonials(data: unknown): Testimonial[] {
  const raw = (data as { items?: unknown } | null | undefined)?.items;
  if (!Array.isArray(raw)) return [];
  const out: Testimonial[] = [];
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const quote = clean(o.quote, 260);
    const name = clean(o.name, 40);
    if (!quote || !name) continue;
    out.push({ quote, name, place: clean(o.place, 40) });
    if (out.length >= MAX_TESTIMONIALS) break;
  }
  return out;
}
