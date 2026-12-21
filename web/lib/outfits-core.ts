import type { WebProduct, WebVariant } from './types';

/**
 * Home "Outfits" lookbook: each outfit is one shirt + one pant, shown as a standing figure. This file is the pure
 * part (no server-only, no React) so it can be unit-tested: the curated list, and how it is matched to the
 * published catalogue. An outfit whose shirt or pant is not published (or has no photo for that colour) is skipped,
 * so the section never shows something a customer cannot buy.
 */
export interface OutfitSeed {
  id: string;
  /** "01", "02" ... printed under the figure. */
  no: string;
  name: string;
  /** Larger figure beside the brand text. Only one outfit should be the feature. */
  feature?: boolean;
  /** Matched against the product slug first, then its title. */
  shirt: { match: string; color: string };
  pant: { match: string; color: string };
  /** Skin tone for the placeholder figure (index into SKIN in outfit-figure.tsx). */
  skin?: number;
  /** Full-length model PNG (transparent background). When set it replaces the placeholder figure. */
  cutout?: string;
}

export const OUTFIT_SEEDS: OutfitSeed[] = [
  { id: 'o1', no: '01', name: 'Mustard and black', shirt: { match: 'nt-linen-cotton-shirt', color: 'Mustard' }, pant: { match: 'nt-pant', color: 'Black' }, skin: 1, cutout: '/models/outfit-o1.webp' },
  { id: 'o2', no: '02', name: 'Sky and khaki', shirt: { match: 'nt-linen-cotton-shirt', color: 'Sky blue' }, pant: { match: 'hoard-chino', color: 'Khaki' }, skin: 2, cutout: '/models/outfit-o2.webp' },
  { id: 'o3', no: '03', name: 'Olive and sand', shirt: { match: 'nt-linen-cotton-shirt', color: 'Dark olive' }, pant: { match: 'nt-korean-linen-pant', color: 'Sand' }, skin: 0, cutout: '/models/outfit-o3.webp' },
  { id: 'o4', no: '04', name: 'Khaki and navy', shirt: { match: 'nt-linen-cotton-shirt', color: 'Khaki' }, pant: { match: 'nt-pant', color: 'Navy' }, skin: 3, cutout: '/models/outfit-o4.webp' },
  { id: 'o5', no: '05', name: 'Black on stone', shirt: { match: 'nt-linen-cotton-shirt', color: 'Black' }, pant: { match: 'nt-relax-pant', color: 'Stone' }, skin: 1, cutout: '/models/outfit-o5.webp' },
  { id: 'o6', no: '06', name: 'Stone and olive', shirt: { match: 'nt-linen-cotton-shirt', color: 'Stone' }, pant: { match: 'nt-relax-pant', color: 'Olive' }, skin: 2, cutout: '/models/outfit-o6.webp' },
  { id: 'o7', no: '07', name: 'Olive and navy', feature: true, shirt: { match: 'nt-linen-cotton-shirt', color: 'Olive' }, pant: { match: 'hoard-chino', color: 'Navy' }, skin: 0, cutout: '/models/outfit-o7.webp' },
];

/** Colour name -> file in /public/preview (the NT shirt photos, cut out). Real photos replace these from the POS later. */
export const SHIRT_PHOTO: Record<string, string> = {
  mustard: '/preview/shirt-mustard.webp',
  'dark olive': '/preview/shirt-dark-olive.webp',
  'sky blue': '/preview/shirt-sky-blue.webp',
  khaki: '/preview/shirt-khaki.webp',
  olive: '/preview/shirt-olive.webp',
  black: '/preview/shirt-black.webp',
  stone: '/preview/shirt-stone.webp',
};

/** What the browser needs about one half of an outfit: enough to pick a colour and size and add it to the bag. */
export interface LookItem {
  groupId: string;
  slug: string;
  title: string;
  color: string;
  colors: string[];
  sizes: string[];
  variants: WebVariant[];
  minPrice: number;
}

export interface Outfit {
  id: string;
  no: string;
  name: string;
  feature: boolean;
  skin: number;
  cutout: string | null;
  shirt: LookItem;
  pant: LookItem;
  shirtPhoto: string;
}

const norm = (s: string) => s.trim().toLowerCase();

function findProduct(products: WebProduct[], match: string): WebProduct | undefined {
  const m = norm(match);
  return products.find(p => p.slug === m) ?? products.find(p => norm(p.title) === m.replace(/-/g, ' '));
}

/** The wanted colour if the product has it, otherwise null (an outfit is a specific pairing, so no silent swap). */
function pickColor(p: WebProduct, want: string): string | null {
  return p.colors.find(c => norm(c) === norm(want)) ?? null;
}

function item(p: WebProduct, color: string): LookItem {
  return {
    groupId: p.id, slug: p.slug, title: p.title, color, colors: p.colors, sizes: p.sizes,
    variants: p.variants, minPrice: p.minPrice,
  };
}

/** Turn the curated list into outfits that can be bought right now (both pieces published, shirt photo on file, something in stock). */
export function resolveOutfits(products: WebProduct[], seeds: OutfitSeed[] = OUTFIT_SEEDS): Outfit[] {
  const out: Outfit[] = [];
  for (const s of seeds) {
    const sp = findProduct(products, s.shirt.match);
    const pp = findProduct(products, s.pant.match);
    if (!sp || !pp) continue;
    const sc = pickColor(sp, s.shirt.color);
    const pc = pickColor(pp, s.pant.color);
    if (!sc || !pc) continue;
    const photo = SHIRT_PHOTO[norm(sc)];
    if (!photo && !s.cutout) continue;
    const hasStock = (p: WebProduct, c: string) => p.variants.some(v => v.color === c && v.stock > 0);
    if (!hasStock(sp, sc) || !hasStock(pp, pc)) continue;
    out.push({
      id: s.id, no: s.no, name: s.name, feature: !!s.feature, skin: s.skin ?? 0, cutout: s.cutout ?? null,
      shirt: item(sp, sc), pant: item(pp, pc), shirtPhoto: photo ?? '',
    });
  }
  // Exactly one feature: the first flagged one, else the last outfit. The rest are the small figures.
  const featureIdx = out.findIndex(o => o.feature);
  const idx = featureIdx >= 0 ? featureIdx : out.length - 1;
  return out.map((o, i) => ({ ...o, feature: i === idx && out.length > 1 }));
}
