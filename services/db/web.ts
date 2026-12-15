// Website store (migration 025, docs/ecommerce/03-ARCHITECTURE.md). Read and publish only;
// orders are created by the website server, stock moves only through the fn_web_* RPCs.
import { supabase } from '../supabaseClient';
import type { WebOrderSummary, WebVariantLink } from '../../types';
import type { SupabaseErrorLike } from './shared';

/** True when the error means the web_* tables / RPCs don't exist on this database yet. */
export function isWebStoreMissing(err: unknown): boolean {
  const e = (err ?? {}) as SupabaseErrorLike;
  return e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42883';
}

export async function fetchWebVariantLinks(): Promise<WebVariantLink[]> {
  const { data, error } = await supabase
    .from('web_product_variants')
    .select('product_id, group_id, is_published');
  if (error) throw error;
  return (data ?? []).map(r => ({ productId: r.product_id, groupId: r.group_id, isPublished: r.is_published }));
}

/** The "On website" tick. Finds or creates the product's web group by name (fn_web_group_key). */
export async function setProductOnWebsite(productId: string, published: boolean): Promise<string> {
  const { data, error } = await supabase.rpc('fn_web_set_product_published', {
    p_product_id: productId,
    p_published: published,
  });
  if (error) throw error;
  return data as string;
}

export async function fetchWebOrders(limit = 100): Promise<WebOrderSummary[]> {
  const { data, error } = await supabase
    .from('web_orders')
    .select('id, order_number, status, fulfilment, customer_name, phone, total_amount, payment_method, payment_status, source, campaign, placed_at')
    .order('placed_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map(r => ({
    id: r.id,
    orderNumber: r.order_number,
    status: r.status,
    fulfilment: r.fulfilment,
    customerName: r.customer_name,
    phone: r.phone,
    totalAmount: Number(r.total_amount),
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    source: r.source,
    campaign: r.campaign,
    placedAt: r.placed_at,
  }));
}
