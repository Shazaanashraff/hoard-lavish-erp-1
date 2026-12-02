// Local-first mirror of the `offers` table, so the POS can apply offers offline.
// Same shape as the categories/brands tag store: read locally first, reconcile
// against Supabase in the background with per-record last-write-wins.
import type { Offer } from '../types';
import { getLocalNamespace, setLocalNamespace } from './localStoreClient';

const NAMESPACE = 'offers';

interface OffersNamespace {
    records: Offer[];
    lastSyncedAt: string | null;
}

export async function loadLocalOffers(): Promise<Offer[]> {
    const stored = await getLocalNamespace<OffersNamespace>(NAMESPACE, { records: [], lastSyncedAt: null });
    return stored.records ?? [];
}

export async function saveLocalOffers(records: Offer[]): Promise<void> {
    await setLocalNamespace(NAMESPACE, { records, lastSyncedAt: new Date().toISOString() });
}

/** Per-id last-write-wins on updatedAt. Records only one side knows about are kept. */
export function mergeOffersLWW(local: Offer[], remote: Offer[]): Offer[] {
    const byId = new Map<string, Offer>();
    for (const o of local) byId.set(o.id, o);
    for (const o of remote) {
        const existing = byId.get(o.id);
        if (!existing || (o.updatedAt ?? '') >= (existing.updatedAt ?? '')) byId.set(o.id, o);
    }
    return [...byId.values()];
}

/** Drop offers soft-deleted more than `olderThanDays` ago (sales keep their own snapshot). */
export function pruneOfferTombstones(records: Offer[], olderThanDays = 90): Offer[] {
    const cutoff = Date.now() - olderThanDays * 86_400_000;
    return records.filter(o => !o.deletedAt || new Date(o.deletedAt).getTime() > cutoff);
}
