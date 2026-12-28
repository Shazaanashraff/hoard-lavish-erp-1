// In-memory stand-in for services/supabaseService: sample data only, nothing leaves the page.
type Any = any;
const wait = (ms = 150) => new Promise(r => setTimeout(r, ms));
let cats: Any[] = [
  { id: 'c1', title: 'Linen pants', slug: 'linen-pants', description: '', imageUrl: null, isPublished: true, showInMenu: true, sort: 0, products: 1 },
  { id: 'c2', title: 'Shirts', slug: 'shirts', description: '', imageUrl: null, isPublished: true, showInMenu: true, sort: 1, products: 0 },
  { id: 'c3', title: 'Perfumes', slug: 'perfumes', description: '', imageUrl: null, isPublished: false, showInMenu: false, sort: 2, products: 0 },
];
let page: Any = {
  fields: { title: 'Nt Relax Pant', slug: 'nt-relax-pant', section: 'CLOTHING', description: 'Easy, airy pant for warm days.', webPrice: null, compareAtPrice: null, sort: 0, isPublished: false,
    details: [{ label: 'Fabric', value: '55% linen, 45% cotton' }] },
  media: [
    { id: 'm1', color: 'Black', kind: 'IMAGE', url: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?w=600', posterUrl: null, alt: 'Black pant, front' },
  ],
  categoryIds: ['c1'],
  rawDetails: {},
};
export const saved: Any[] = [];
export async function fetchWebGroupPage() { await wait(); return JSON.parse(JSON.stringify(page)); }
export async function saveWebGroupPage(_id: string, p: Any) { await wait(400); saved.push(p); page = { ...page, ...JSON.parse(JSON.stringify(p)), media: p.media.map((m: Any, i: number) => ({ ...m, id: m.id ?? `n${Date.now()}${i}` })) }; (window as Any).__saved = saved; }
export async function fetchWebCategories() { await wait(); return JSON.parse(JSON.stringify(cats)); }
export async function saveWebCategory(c: Any) { await wait(300); if (c.id) cats = cats.map(x => (x.id === c.id ? { ...x, ...c } : x)); else { c = { ...c, id: `c${Date.now()}`, products: 0 }; cats.push(c); } return c.id; }
export async function deleteWebCategory(id: string) { await wait(); cats = cats.filter(c => c.id !== id); }
export async function uploadWebMedia() { await wait(300); throw new Error('Uploads are not set up on the website yet (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL). You can paste a link to a file instead.'); }
export async function refreshStoreCache() { await wait(); return true; }
