import type { WebCollection, WebProduct } from './types';
import type { Offer } from './offers-core';
import FLOW from './flow-manifest.json';

/**
 * Sample catalogue for design previews only. It is used when the store has no database connection AND
 * STORE_DEMO=1 is set, so a preview deployment can show the design without any shop data or keys.
 * A live deployment (SUPABASE_URL set) never reads this file's data.
 */
export function isDemo(): boolean {
  return process.env.STORE_DEMO === '1' && !(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

interface Seed {
  slug: string;
  title: string;
  price: number;
  colors: string[];
  sizes: string[];
  /** Units per variant; a number per colour lets one colour run low or sell out. */
  stock: number | Record<string, number>;
  compareAt?: number;
  /** Admin's custom "only N left" number, to preview that look. */
  urgencyLeft?: number;
  description: string;
  /** Colour -> that colour's photo (a path or URL). */
  photos?: Record<string, string>;
  /** Pictures shown after the colour photo, for every colour (e.g. a size chart). */
  extraPhotos?: string[];
  details?: Record<string, string>;
}

const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const WAIST = ['30', '32', '34', '36'];

/** NT shirt photos per colour (cut out) and the size chart: copied into /public/preview so the preview does not depend on Drive. */
const SHIRT_PHOTOS: Record<string, string> = {
  Mustard: '/preview/shirt-mustard.webp',
  'Dark olive': '/preview/shirt-dark-olive.webp',
  'Sky blue': '/preview/shirt-sky-blue.webp',
  Khaki: '/preview/shirt-khaki.webp',
  Olive: '/preview/shirt-olive.webp',
  Black: '/preview/shirt-black.webp',
  Stone: '/preview/shirt-stone.webp',
};
const SHIRT_SIZE_CHART = '/preview/shirt-size-chart.png';
export const DEMO_HERO_POSTER = '/preview/hero-poster.webp';

const SEEDS: Seed[] = [
  { slug: 'nt-linen-cotton-shirt', title: 'NT linen-cotton shirt', price: 5950, colors: Object.keys(SHIRT_PHOTOS), sizes: ['M', 'L', 'XL', 'XXL'], stock: 6,
    photos: SHIRT_PHOTOS, extraPhotos: [SHIRT_SIZE_CHART],
    details: { Fabric: 'Linen-cotton blend', Fit: 'Classic, button-down collar', Care: 'Cool wash, line dry' },
    description: 'Classic, breathable and easy to wear. The cool, relaxed texture of linen with the soft, easy-care comfort of cotton, cut with a button-down collar, button cuffs and a full front placket. Light and airy for warm days; dress it up with tailored trousers or wear it open over a tee.' },
  { slug: 'nt-pant', title: 'NT pant', price: 5900, colors: ['Black', 'Navy', 'Khaki'], sizes: WAIST, stock: 5,
    details: { Fabric: 'Polyester blend', Fit: 'Straight leg', Care: 'Machine wash cold' },
    description: 'A modern take on the smart-casual chino. A polyester blend that resists creases and keeps its shape, with slant front pockets, welt back pockets, a zip fly and a button waistband. From office hours to the weekend.' },
  { slug: 'nt-relax-pant', title: 'NT relax pant', price: 6200, colors: ['Black', 'Olive', 'Stone'], sizes: WAIST, stock: { Black: 5, Olive: 2, Stone: 4 },
    details: { Fabric: 'PVC twill', Fit: 'Relaxed', Care: 'Wipe clean, cool wash' },
    description: 'Bold and easy to wear: a glossy, water-resistant PVC twill in a relaxed cut with extra room through the hip and leg. Clean hardware and a sleek front closure. Pair with oversized knits or graphic tees.' },
  { slug: 'nt-korean-linen-pant', title: 'NT Korean linen pant', price: 6450, colors: ['Sand', 'Black', 'Olive'], sizes: WAIST, stock: 4,
    details: { Fabric: 'Loxley canvas linen', Fit: 'Relaxed, gently tapered', Care: 'Cool wash, line dry' },
    description: 'Unstructured comfort in a premium canvas linen with a rich woven texture. A roomier fit through the seat and thigh that tapers gently down the leg, with a front button closure. Beach days, markets or easy evenings.' },
  { slug: 'hoard-chino', title: 'Hoard chino', price: 5450, colors: ['Khaki', 'Navy', 'Black', 'Stone'], sizes: WAIST, stock: 6, urgencyLeft: 3,
    details: { Fabric: 'Premium twill', Fit: 'Tailored', Care: 'Machine wash cold' },
    description: 'Everyday chinos in a durable premium twill with a clean structure and all-day comfort. A tailored fit that dresses up or down. Picture colours may differ slightly from the real thing.' },
  { slug: 'heavy-oversized-tee', title: 'Heavy oversized tee', price: 3450, colors: ['Black', 'Ecru', 'Navy', 'Rust'], sizes: SIZES, stock: 8,
    description: 'Thick cotton jersey with a dropped shoulder and a boxy fit. Holds its shape after many washes.' },
  { slug: 'linen-kurta-set', title: 'Linen kurta set', price: 8900, colors: ['Ecru', 'Sand'], sizes: SIZES, stock: 3, compareAt: 9900,
    description: 'A linen kurta with matching pants. Light enough for a wedding in April.' },
  { slug: 'base-short', title: 'Base short', price: 3950, colors: ['Stone', 'Olive', 'Black'], sizes: WAIST, stock: 0,
    description: 'A clean short with an elastic back and a 7 inch leg. Back soon.' },
];

const flow = FLOW as Record<string, string>;
const colourKey = (c: string) => c.toLowerCase().trim().replace(/\s+/g, '-');
/**
 * Each colour's photo: the supplied one, else a Google Flow picture dropped into public/flow/products as
 * `<slug>-<colour>.webp` (see docs/website/google-flow-prompts.md), else none (the card draws its neat placeholder).
 */
function photosFor(seed: Seed): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of seed.colors) {
    const url = seed.photos?.[c] ?? flow[`products/${seed.slug}-${colourKey(c)}`];
    if (url) out[c] = url;
  }
  return out;
}

function build(seed: Seed, i: number): WebProduct {
  const variants = seed.colors.flatMap(color => seed.sizes.map(size => ({
    productId: `demo-${seed.slug}-${color}-${size}`.toLowerCase(),
    name: seed.title.toUpperCase(),
    color,
    size,
    price: seed.price,
    stock: typeof seed.stock === 'number' ? seed.stock : (seed.stock[color] ?? 0),
  })));
  const totalStock = variants.reduce((s, v) => s + v.stock, 0);
  return {
    id: `demo-${i}`,
    slug: seed.slug,
    title: seed.title,
    section: 'CLOTHING',
    description: seed.description,
    details: seed.details ?? { Fabric: '100% cotton', Fit: 'Relaxed', Care: 'Cool wash, line dry' },
    urgencyLeft: seed.urgencyLeft ?? null,
    compareAtPrice: seed.compareAt ?? null,
    variants,
    media: [
      ...Object.entries(photosFor(seed)).map(([color, url], n) => ({
        id: `m-${color.toLowerCase().replace(/\s+/g, '-')}`, color, kind: 'IMAGE' as const, url, posterUrl: null, alt: `${seed.title} in ${color.toLowerCase()}`, position: n,
      })),
      ...(seed.extraPhotos ?? []).map((url, n) => ({
        id: `x-${n}`, color: null, kind: 'IMAGE' as const, url, posterUrl: null, alt: `${seed.title} size chart`, position: 100 + n,
      })),
    ],
    colors: seed.colors,
    sizes: seed.sizes,
    minPrice: seed.price,
    maxPrice: seed.price,
    totalStock,
  };
}

export const DEMO_PRODUCTS: WebProduct[] = SEEDS.map(build);

const ids = (slugs: string[]) => slugs.map(s => DEMO_PRODUCTS.find(p => p.slug === s)!.id);

export const DEMO_COLLECTIONS: WebCollection[] = [
  { id: 'demo-c1', slug: 'shirts', title: 'Shirts', description: 'Linen-cotton shirts and tees.', imageUrl: null, showInMenu: true,
    productIds: ids(['nt-linen-cotton-shirt', 'heavy-oversized-tee']) },
  { id: 'demo-c2', slug: 'trousers', title: 'Trousers', description: 'Chinos, linen and relaxed pants.', imageUrl: DEMO_HERO_POSTER, showInMenu: true,
    productIds: ids(['nt-pant', 'nt-relax-pant', 'nt-korean-linen-pant', 'hoard-chino', 'base-short']) },
  { id: 'demo-c3', slug: 'kurta-sets', title: 'Kurta sets', description: 'Linen sets for the season.', imageUrl: null, showInMenu: true,
    productIds: ids(['linen-kurta-set']) },
  { id: 'demo-c4', slug: 'linen', title: 'Linen', description: 'Everything with linen in it.', imageUrl: null, showInMenu: false,
    productIds: ids(['nt-linen-cotton-shirt', 'nt-korean-linen-pant', 'linen-kurta-set']) },
];

/** `slugs` stand in for the products ticked on a POS offer. */
export const DEMO_OFFERS = [
  { title: 'Any 2 tees', text: 'Rs 6,000 for two heavy tees, any colour', slugs: ['heavy-oversized-tee', 'base-short'] },
  { title: 'Linen week', text: '15% off every linen shirt until Sunday', slugs: ['nt-linen-cotton-shirt', 'linen-kurta-set'] },
  { title: 'Pant + belt', text: 'A free belt with any pant over Rs 5,000', slugs: ['nt-pant', 'nt-relax-pant', 'hoard-chino'] },
];

/** Every variant id (the POS product ids an offer ticks) of the given sample products. */
const variantIds = (slugs: string[]) => DEMO_PRODUCTS.filter(p => slugs.includes(p.slug)).flatMap(p => p.variants.map(v => v.productId));

const demoOffer = (id: string, name: string, description: string, rule: Partial<Offer>, slugs: string[], priority: number): Offer => ({
  id, name, description, type: 'PERCENT_OFF', buyQty: 0, getQty: 0, discountPct: 0, amount: 0, bundleQty: 0, bundlePrice: 0,
  productIds: variantIds(slugs), getProductIds: [], branchIds: null, startDate: '', endDate: '', isPaused: false, priority,
  createdAt: '', updatedAt: '', deletedAt: null, ...rule,
});

/**
 * The sample offers as real offer rules, so the Offers page lists them and the bag and checkout price them with the
 * same engine as the live store. "Pant + belt" stays a banner only: the sample catalogue has no belt.
 */
export const DEMO_OFFER_RULES: Offer[] = [
  demoOffer('demo-linen', 'Linen week', 'Every linen shirt and kurta set', { type: 'PERCENT_OFF', discountPct: 15 }, ['nt-linen-cotton-shirt', 'linen-kurta-set'], 2),
  demoOffer('demo-tees', 'Any 2 tees', 'Two heavy tees, any colour', { type: 'BUNDLE_PRICE', bundleQty: 2, bundlePrice: 6000 }, ['heavy-oversized-tee'], 1),
];

export function demoVariant(productId: string) {
  for (const p of DEMO_PRODUCTS) {
    const v = p.variants.find(x => x.productId === productId);
    if (v) return { product: p, variant: v };
  }
  return null;
}
