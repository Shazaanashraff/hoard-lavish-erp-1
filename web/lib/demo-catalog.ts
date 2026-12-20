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
  description: string;
}

const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const WAIST = ['30', '32', '34', '36'];

const SEEDS: Seed[] = [
  { slug: 'relaxed-linen-shirt', title: 'Relaxed linen shirt', price: 6450, colors: ['Sand', 'Ecru', 'Olive', 'Navy', 'Black'], sizes: SIZES, stock: 6,
    description: 'Pure linen in a relaxed cut that sits off the body and breathes in the heat. Softens with every wash.' },
  { slug: 'nt-relax-pant', title: 'NT relax pant', price: 5900, colors: ['Olive', 'Black', 'Stone'], sizes: WAIST, stock: { Olive: 2, Black: 5, Stone: 4 },
    description: 'An easy straight pant with a drawstring waist and deep pockets. Made for long days.' },
  { slug: 'heavy-oversized-tee', title: 'Heavy oversized tee', price: 3450, colors: ['Black', 'Ecru', 'Navy', 'Rust'], sizes: SIZES, stock: 8,
    description: 'Thick cotton jersey with a dropped shoulder and a boxy fit. Holds its shape after many washes.' },
  { slug: 'cuban-collar-shirt', title: 'Cuban collar shirt', price: 5750, colors: ['Rust', 'Ecru'], sizes: SIZES, stock: 5, compareAt: 6500,
    description: 'An open camp collar, a straight hem and a soft drape. Wear it open over a tee or buttoned.' },
  { slug: 'standard-baggy-pant', title: 'Standard baggy pant', price: 6200, colors: ['Navy', 'Stone', 'Black'], sizes: WAIST, stock: 6,
    description: 'A wide, relaxed leg in a mid-weight twill. Sits at the waist and falls straight.' },
  { slug: 'base-short', title: 'Base short', price: 3950, colors: ['Stone', 'Olive', 'Black'], sizes: WAIST, stock: 7,
    description: 'A clean short with an elastic back and a 7 inch leg.' },
  { slug: 'linen-kurta-set', title: 'Linen kurta set', price: 8900, colors: ['Ecru', 'Sand'], sizes: SIZES, stock: 3,
    description: 'A linen kurta with matching pants. Light enough for a wedding in April.' },
  { slug: 'linen-pant', title: 'Linen pant', price: 5450, colors: ['Sand', 'Ecru', 'Black'], sizes: WAIST, stock: 0,
    description: 'A loose linen pant with a drawstring. Back soon.' },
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
    details: { Fabric: seed.title.toLowerCase().includes('linen') ? '100% linen' : '100% cotton', Fit: 'Relaxed', Care: 'Cool wash, line dry' },
    compareAtPrice: seed.compareAt ?? null,
    variants,
    media: [],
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
  { id: 'demo-c1', slug: 'shirts', title: 'Shirts', description: 'Linen, cotton and Cuban collars.', imageUrl: null, showInMenu: true,
    productIds: ids(['relaxed-linen-shirt', 'cuban-collar-shirt', 'heavy-oversized-tee']) },
  { id: 'demo-c2', slug: 'trousers', title: 'Trousers', description: 'Relaxed pants and shorts.', imageUrl: null, showInMenu: true,
    productIds: ids(['standard-baggy-pant', 'nt-relax-pant', 'linen-pant', 'base-short']) },
  { id: 'demo-c3', slug: 'kurta-sets', title: 'Kurta sets', description: 'Linen sets for the season.', imageUrl: null, showInMenu: true,
    productIds: ids(['linen-kurta-set']) },
  { id: 'demo-c4', slug: 'linen', title: 'Linen', description: 'Everything in linen.', imageUrl: null, showInMenu: true,
    productIds: ids(['relaxed-linen-shirt', 'linen-kurta-set', 'linen-pant']) },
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
