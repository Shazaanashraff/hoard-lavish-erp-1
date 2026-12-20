import { describe, it, expect, vi, beforeEach } from 'vitest';

// INV-10: replaying a queued supplier payment must never create a second row.

const table: { rows: any[]; upserts: any[]; inserts: any[]; existing: any[] } = { rows: [], upserts: [], inserts: [], existing: [] };

vi.mock('../services/supabaseClient', () => {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    limit: () => Promise.resolve({ data: table.existing, error: null }),
    upsert: (row: any, opts: any) => {
      table.upserts.push({ row, opts });
      // "ignoreDuplicates": a row whose id is already stored is skipped.
      if (!table.rows.some(r => r.id === row.id)) table.rows.push(row);
      return Promise.resolve({ error: null });
    },
    insert: (row: any) => { table.inserts.push(row); table.rows.push(row); return Promise.resolve({ error: null }); },
  };
  return { supabase: { from: () => chain }, DB_SCHEMA: 'public' };
});

import { insertSupplierTransaction } from '../services/db/suppliers';
import { isAutoRetryable, isForeignKeyViolation, MAX_AUTO_RETRIES } from '../utils/idempotentSync';

const txn = (id: string) => ({
  id, supplierId: '11111111-1111-4111-8111-111111111111', supplierName: 'SHABIR',
  amount: 45000, date: '2026-11-30T00:00:00.000Z', type: 'PAYMENT' as const,
  reference: 'R1', notes: '', affectsAccounting: false,
});

beforeEach(() => { table.rows = []; table.upserts = []; table.inserts = []; table.existing = []; });

describe('insertSupplierTransaction replay', () => {
  it('replaying the same UUID item 50 times stores one row', async () => {
    const t = txn('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    for (let i = 0; i < 50; i++) await insertSupplierTransaction(t);
    expect(table.rows).toHaveLength(1);
    expect(table.upserts[0].opts).toEqual({ onConflict: 'id', ignoreDuplicates: true });
    expect(table.upserts[0].row.id).toBe(t.id);
  });

  it('a legacy short id is skipped when the same payment is already stored', async () => {
    table.existing = [{ id: 'x' }];
    await insertSupplierTransaction(txn('k3j2h1g0f'));
    expect(table.rows).toHaveLength(0);
  });

  it('a legacy short id with nothing stored yet is inserted once', async () => {
    await insertSupplierTransaction(txn('k3j2h1g0f'));
    expect(table.inserts).toHaveLength(1);
    expect(table.inserts[0]).not.toHaveProperty('id');
  });
});

describe('retry limits', () => {
  it('stops auto-retrying after MAX_AUTO_RETRIES failures', () => {
    expect(isAutoRetryable({ status: 'FAILED', retryCount: MAX_AUTO_RETRIES - 1 })).toBe(true);
    expect(isAutoRetryable({ status: 'FAILED', retryCount: MAX_AUTO_RETRIES })).toBe(false);
    expect(isAutoRetryable({ status: 'PENDING', retryCount: 0 })).toBe(true);
    expect(isAutoRetryable({ status: 'SYNCING', retryCount: 0 })).toBe(false);
  });
  it('recognises a foreign-key violation (deleted product)', () => {
    expect(isForeignKeyViolation({ code: '23503' })).toBe(true);
    expect(isForeignKeyViolation({ code: '42501' })).toBe(false);
    expect(isForeignKeyViolation(null)).toBe(false);
  });
});

describe('StoreContext wiring (static)', () => {
  it('does not re-run the auto-sync effect on isSyncingOfflineQueue and no longer forces the queue', async () => {
    const fs = await import('fs'); const path = await import('path');
    const src = fs.readFileSync(path.resolve(__dirname, '../context/StoreContext.tsx'), 'utf-8');
    expect(src).not.toMatch(/\[useSupabase, isSyncingOfflineQueue/);
    expect(src).not.toContain("forceQueueOnError: true }\n    );\n  };\n\n  const addSupplierTransaction");
    expect(src).toContain('applySupplierStockLines');
  });
});
