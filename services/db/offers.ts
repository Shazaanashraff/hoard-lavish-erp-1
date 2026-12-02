import { supabase } from '../supabaseClient';
import type { Offer } from '../../types';

export const mapOffer = (r: any): Offer => ({
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    type: r.type,
    buyQty: Number(r.buy_qty ?? 1),
    getQty: Number(r.get_qty ?? 1),
    discountPct: Number(r.discount_pct ?? 100),
    amount: Number(r.amount ?? 0),
    bundleQty: Number(r.bundle_qty ?? 2),
    bundlePrice: Number(r.bundle_price ?? 0),
    productIds: r.product_ids ?? [],
    getProductIds: r.get_product_ids ?? [],
    branchIds: r.branch_ids && r.branch_ids.length > 0 ? r.branch_ids : null,
    startDate: String(r.start_date).slice(0, 10),
    endDate: String(r.end_date).slice(0, 10),
    isPaused: !!r.is_paused,
    priority: Number(r.priority ?? 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at ?? null,
});

const toRow = (o: Offer) => ({
    id: o.id,
    name: o.name,
    description: o.description,
    type: o.type,
    buy_qty: o.buyQty,
    get_qty: o.getQty,
    discount_pct: o.discountPct,
    amount: o.amount,
    bundle_qty: o.bundleQty,
    bundle_price: o.bundlePrice,
    product_ids: o.productIds,
    get_product_ids: o.getProductIds,
    branch_ids: o.branchIds && o.branchIds.length > 0 ? o.branchIds : null,
    start_date: o.startDate,
    end_date: o.endDate,
    is_paused: o.isPaused,
    priority: o.priority,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
    deleted_at: o.deletedAt,
});

/** Offers is a small admin table — `since` keeps realtime/delta refreshes cheap. */
export async function fetchOffers(opts?: { since?: string }): Promise<Offer[]> {
    let query = supabase.from('offers').select('*');
    if (opts?.since) query = query.gt('updated_at', opts.since);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map(mapOffer);
}

/** Insert-or-update by id. Soft delete = upsert with deletedAt set. */
export async function upsertOffer(offer: Offer): Promise<void> {
    const { error } = await supabase.from('offers').upsert(toRow(offer), { onConflict: 'id' });
    if (error) throw error;
}
