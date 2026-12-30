import { describe, it, expect, vi } from 'vitest';
import { fetchAllPages } from './shared';

describe('fetchAllPages', () => {
  it('keeps reading past the 1000-row cap until a short page', async () => {
    const all = Array.from({ length: 2345 }, (_, i) => i);
    const build = vi.fn(async (from: number, to: number) => ({ data: all.slice(from, Math.min(to + 1, from + 1000)), error: null }));
    const rows = await fetchAllPages<number>(build);
    expect(rows).toHaveLength(2345);
    expect(build).toHaveBeenCalledTimes(3);
    expect(build.mock.calls.map(c => c.slice(0, 2))).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it('stops at max', async () => {
    const build = vi.fn(async (from: number, to: number) => ({ data: Array.from({ length: to - from + 1 }, (_, i) => from + i), error: null }));
    expect(await fetchAllPages<number>(build, 1500)).toHaveLength(1500);
  });
  it('throws the server error', async () => {
    await expect(fetchAllPages(async () => ({ data: null, error: new Error('boom') }))).rejects.toThrow('boom');
  });
});
