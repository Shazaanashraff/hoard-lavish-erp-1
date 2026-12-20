import type { WebCollection, WebProduct } from './types';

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
  /** Colour -> Drive file id of that colour's photo. */
  photos?: Record<string, string>;
  /** Drive ids shown after the colour photo, for every colour (e.g. a size chart). */
  extraPhotos?: string[];
  details?: Record<string, string>;
}

const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const WAIST = ['30', '32', '34', '36'];

/** Shazaan's asset folder (Dec 20): NT shirt photos per colour, a size chart, and a store video. Served from Drive for the preview only. */
const drive = (id: string, w = 1200) => `https://lh3.googleusercontent.com/d/${id}=w${w}`;
const SHIRT_PHOTOS: Record<string, string> = {
  Mustard: '1uBiowP9lQMtTD5qgBVQ5BXW1cj4Ba6kF',
  'Dark olive': '1IV7ZEc8YZnSIVPjn6BGRwzO269Kg8N5L',
  'Sky blue': '15E8_DFbKCHgQSE_IAqOefW8Ko6e1Epww',
  Khaki: '1xeB7F42AP4ODN8BLEPY4Zy7drNJNgA3p',
  Olive: '1UE0aqU1a0WgTXLqWb7FY8HO44lQHUzvu',
  Black: '1oE-FO4zc2PAf24E_jeWpS1ZX-A9PHiEN',
  Stone: '1LG7_lmXUheHNnAApBEz7i6JtGzo3uJC-',
};
const SHIRT_SIZE_CHART = '1MFUjpi096LFbQxCF2MlIXuNHIbpkg4jL';
export const DEMO_HERO_POSTER = drive('1r5dbfb7kFtn46Exc86vLxyqwhMTjM-_Q', 1080);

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
      ...Object.entries(seed.photos ?? {}).map(([color, id], n) => ({
        id: `m-${id}`, color, kind: 'IMAGE' as const, url: drive(id), posterUrl: null, alt: `${seed.title} in ${color.toLowerCase()}`, position: n,
      })),
      ...(seed.extraPhotos ?? []).map((id, n) => ({
        id: `x-${id}`, color: null, kind: 'IMAGE' as const, url: drive(id), posterUrl: null, alt: `${seed.title} size chart`, position: 100 + n,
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

export const DEMO_OFFERS = [
  { title: 'Any 2 tees', text: 'Rs 6,000 for two heavy tees, any colour' },
  { title: 'Linen week', text: '15% off every linen shirt until Sunday' },
  { title: 'Pant + belt', text: 'A free belt with any pant over Rs 5,000' },
];

export function demoVariant(productId: string) {
  for (const p of DEMO_PRODUCTS) {
    const v = p.variants.find(x => x.productId === productId);
    if (v) return { product: p, variant: v };
  }
  return null;
}
