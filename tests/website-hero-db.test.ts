import { describe, it, expect, vi, beforeEach } from 'vitest';

// Home banner + "only N left" database layer (services/db/web.ts) and the R2 upload client (services/db/webMedia.ts).

interface Call { op: string; table: string; args: unknown[] }
const calls: Call[] = [];
let heroRow: { id: string; data: unknown } | null = null;
let groupDetails: Record<string, unknown> = {};
let urgencyRows: { id: string; urgency: string | null }[] = [];

vi.mock('../services/supabaseClient', () => {
  const make = (table: string) => {
    const state: { op: string; payload?: unknown } = { op: 'select' };
    const chain: any = {
      select: (...a: unknown[]) => { calls.push({ op: 'select', table, args: a }); return chain; },
      eq: (...a: unknown[]) => { calls.push({ op: 'eq', table, args: a }); return chain; },
      not: (...a: unknown[]) => { calls.push({ op: 'not', table, args: a }); return chain; },
      order: () => chain,
      limit: () => chain,
      update: (p: unknown) => { state.op = 'update'; state.payload = p; calls.push({ op: 'update', table, args: [p] }); return chain; },
      insert: (p: unknown) => { calls.push({ op: 'insert', table, args: [p] }); return Promise.resolve({ error: null }); },
      maybeSingle: () => Promise.resolve({ data: table === 'web_content_blocks' ? heroRow : null, error: null }),
      single: () => Promise.resolve({ data: { details: groupDetails }, error: null }),
      then: (res: (v: unknown) => unknown) => {
        const data = table === 'web_product_groups' && state.op === 'select' ? urgencyRows : null;
        return Promise.resolve({ data, error: null }).then(res);
      },
    };
    return chain;
  };
  return { supabase: { from: make }, DB_SCHEMA: 'public' };
});

import { fetchWebHero, fetchWebUrgency, saveWebHero, setWebUrgencyLeft } from '../services/db/web';
import { normalizeHero } from '../web/lib/hero-core';

beforeEach(() => {
  calls.length = 0;
  heroRow = null;
  groupDetails = {};
  urgencyRows = [];
});

const lastOf = (op: string, table: string) => [...calls].reverse().find(c => c.op === op && c.table === table);

describe('home banner storage', () => {
  it('reads the stored banner and falls back to the built-in one when none is saved', async () => {
    expect((await fetchWebHero()).slides).toEqual([]);
    heroRow = { id: 'h1', data: { title: 'Eid', slides: [{ kind: 'IMAGE', url: 'https://m.example.com/a.jpg' }] } };
    const h = await fetchWebHero();
    expect(h.title).toBe('Eid');
    expect(h.slides).toHaveLength(1);
  });

  it('first save inserts one home_hero row, active, with the slides in order', async () => {
    const h = normalizeHero({ title: 'Eid', slides: [{ kind: 'IMAGE', url: 'https://m.example.com/a.jpg' }, { kind: 'VIDEO', url: 'https://m.example.com/b.mp4' }] });
    await saveWebHero(h);
    const ins = lastOf('insert', 'web_content_blocks')!.args[0] as { placement: string; is_active: boolean; data: { slides: { url: string }[] } };
    expect(ins.placement).toBe('home_hero');
    expect(ins.is_active).toBe(true);
    expect(ins.data.slides.map(s => s.url)).toEqual(['https://m.example.com/a.jpg', 'https://m.example.com/b.mp4']);
  });

  it('later saves update the same row (and switch it back on, with no date window)', async () => {
    heroRow = { id: 'h1', data: {} };
    await saveWebHero(normalizeHero({ title: 'Again' }));
    expect(lastOf('insert', 'web_content_blocks')).toBeUndefined();
    const up = lastOf('update', 'web_content_blocks')!.args[0] as { is_active: boolean; starts_at: null; ends_at: null };
    expect(up).toMatchObject({ is_active: true, starts_at: null, ends_at: null });
    expect(calls.some(c => c.op === 'eq' && c.args[0] === 'id' && c.args[1] === 'h1')).toBe(true);
  });

  it('refuses to save a banner the store would not show', async () => {
    await expect(saveWebHero({ ...normalizeHero({}), title: '' })).rejects.toThrow(/headline/);
    await expect(saveWebHero({ ...normalizeHero({}), slides: [{ kind: 'IMAGE', url: 'http://insecure.example.com/a.jpg', posterUrl: null, alt: '' }] })).rejects.toThrow(/https/);
    expect(calls.some(c => c.op === 'insert' || c.op === 'update')).toBe(false);
  });
});

describe('"only N left" storage', () => {
  it('reads only valid numbers', async () => {
    urgencyRows = [{ id: 'g1', urgency: '3' }, { id: 'g2', urgency: 'lots' }, { id: 'g3', urgency: '0' }, { id: 'g4', urgency: '99' }];
    expect(await fetchWebUrgency()).toEqual({ g1: 3, g4: 99 });
  });

  it('sets the number without losing the group’s other details', async () => {
    groupDetails = { Fabric: 'Linen', Fit: 'Relaxed' };
    await setWebUrgencyLeft('g1', 4);
    expect((lastOf('update', 'web_product_groups')!.args[0] as { details: unknown }).details).toEqual({ Fabric: 'Linen', Fit: 'Relaxed', urgencyLeft: 4 });
  });

  it('clearing removes only that key', async () => {
    groupDetails = { Fabric: 'Linen', urgencyLeft: 4 };
    await setWebUrgencyLeft('g1', null);
    expect((lastOf('update', 'web_product_groups')!.args[0] as { details: unknown }).details).toEqual({ Fabric: 'Linen' });
  });

  it('refuses a number the store would ignore', async () => {
    for (const bad of [0, 100, 2.5, -1, Number.NaN]) await expect(setWebUrgencyLeft('g1', bad)).rejects.toThrow(/1 to 99/);
    expect(calls.some(c => c.op === 'update')).toBe(false);
  });
});
