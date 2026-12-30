import { describe, it, expect } from 'vitest';
import { inMonth, monthRange, recentMonths } from './month';

describe('month helpers', () => {
  it('covers the whole month, last day included', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28T23:59:59.999', lastDay: '2026-02-28' });
    expect(monthRange('2026-12').to).toBe('2026-12-31T23:59:59.999');
  });
  it('lists the last 12 months newest first, across a year end', () => {
    const m = recentMonths(12, new Date(2026, 11, 30));
    expect(m).toHaveLength(12);
    expect(m[0]).toBe('2026-12');
    expect(m[11]).toBe('2026-01');
    expect(recentMonths(3, new Date(2027, 0, 5))).toEqual(['2027-01', '2026-12', '2026-11']);
  });
  it('matches stored bill dates by month', () => {
    expect(inMonth('2026-12-31T23:10:00+00:00', '2026-12')).toBe(true);
    expect(inMonth('2027-01-01T00:05:00+00:00', '2026-12')).toBe(false);
  });
});
