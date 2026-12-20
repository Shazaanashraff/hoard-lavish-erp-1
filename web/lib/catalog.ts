import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { db, isDbConfigured } from './supabase-server';
import { DEMO_COLLECTIONS, DEMO_PRODUCTS, isDemo } from './demo-catalog';
import { buildProduct, type GroupRow, type MediaRow, type VariantRow } from './catalog-core';
import type { StoreSettings, WebCollection, WebProduct } from './types';

/**
 * Catalogue reads. Content is cached (tag `catalog`) so Supabase is read when the POS
 * publishes a change (it calls /api/revalidate), not once per visitor: free-tier egress.
 * Stock on listings may lag by up to the cache life; the product page re-reads stock live.
 */

const DEFAULT_SETTINGS: StoreSettings = {
  fulfilmentBranchId: null,
  pickupEnabled: true,
  pickupBranchId: null,
  lowStockThreshold: 5,
  reservationMinutes: 30,
  whatsappNumber: '',
  supportEmail: '',
  supportPhone: '',
};

export async function getSettings(): Promise<StoreSettings> {
  'use cache';
  cacheTag('catalog');
  cacheLife('hours');
  if (!isDbConfigured()) return DEFAULT_SETTINGS;
  const { data, error } = await db().from('web_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !data) return DEFAULT_SETTINGS;
  return {
    fulfilmentBranchId: data.fulfilment_branch_id,
    pickupEnabled: data.pickup_enabled,
    pickupBranchId: data.pickup_branch_id,
    lowStockThreshold: data.low_stock_threshold,
    reservationMinutes: data.reservation_minutes,
    whatsappNumber: data.whatsapp_number,
    supportEmail: data.support_email,
    supportPhone: data.support_phone,
  };
}

async function stockFor(productIds: string[], branchId: string | null): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!branchId || productIds.length === 0) return map;
  const { data } = await db()
    .from('product_branch_stock')
    .select('product_id, quantity')
    .eq('branch_id', branchId)
    .in('product_id', productIds);
  for (const r of data ?? []) map.set(r.product_id, r.quantity);
  return map;
}

async function loadProducts(groupFilter?: { slug: string }): Promise<WebProduct[]> {
  if (isDemo()) return groupFilter ? DEMO_PRODUCTS.filter(p => p.slug === groupFilter.slug) : DEMO_PRODUCTS;
  if (!isDbConfigured()) return [];
  const settings = await getSettings();

  let gq = db()
    .from('web_product_groups')
    .select('id, slug, title, section, description, details, web_price, compare_at_price, sort')
    .eq('is_published', true)
    .order('sort');
  if (groupFilter) gq = gq.eq('slug', groupFilter.slug);
  const { data: groups, error } = await gq;
  if (error || !groups?.length) return [];

  const groupIds = groups.map(g => g.id);
  const [{ data: variants }, { data: media }] = await Promise.all([
    db()
      .from('web_product_variants')
      .select('product_id, group_id, web_price, sort, products(name, price, color, size)')
      .eq('is_published', true)
      .in('group_id', groupIds),
    db()
      .from('web_media')
      .select('id, group_id, color, kind, url, poster_url, alt, position')
      .in('group_id', groupIds),
  ]);

  const vrows = (variants ?? []) as unknown as VariantRow[];
  const stock = await stockFor(vrows.map(v => v.product_id), settings.fulfilmentBranchId);

  return (groups as GroupRow[])
    .map(g => buildProduct(g, vrows, (media ?? []) as MediaRow[], stock))
    .filter((p): p is WebProduct => p !== null);
}

export async function getProducts(): Promise<WebProduct[]> {
  'use cache';
  cacheTag('catalog');
  cacheLife({ stale: 300, revalidate: 900, expire: 86400 });
  return loadProducts();
}

export async function getProductBySlug(slug: string): Promise<WebProduct | null> {
  'use cache';
  cacheTag('catalog', `product:${slug}`);
  cacheLife({ stale: 60, revalidate: 300, expire: 86400 });
  const [p] = await loadProducts({ slug });
  return p ?? null;
}

export async function getCollections(): Promise<WebCollection[]> {
  'use cache';
  cacheTag('catalog');
  cacheLife('hours');
  if (isDemo()) return DEMO_COLLECTIONS;
  if (!isDbConfigured()) return [];
  const { data } = await db()
    .from('web_collections')
    .select('id, slug, title, description, image_url, show_in_menu, web_collection_items(group_id, position)')
    .eq('is_published', true)
    .order('sort');
  return (data ?? []).map(c => ({
    id: c.id,
    slug: c.slug,
    title: c.title,
    description: c.description,
    imageUrl: c.image_url,
    showInMenu: c.show_in_menu,
    productIds: ((c.web_collection_items ?? []) as { group_id: string; position: number }[])
      .sort((a, b) => a.position - b.position)
      .map(i => i.group_id),
  }));
}
