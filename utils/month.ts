// Month helpers for report filters. Bills are stored as the shop's own wall-clock
// time (no time zone), so a month is simply YYYY-MM-01 up to the last day's 23:59:59.

const pad = (n: number) => String(n).padStart(2, '0');

/** Today (or `d`) as YYYY-MM-DD in the till's own time, not UTC. */
export const localDateString = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** This month (or `d`'s) as YYYY-MM. */
export const monthKey = (d: Date = new Date()): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

/** First and last moment of a YYYY-MM month, for `gte` / `lte` filters. */
export function monthRange(ym: string): { from: string; to: string; lastDay: string } {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${ym}-01`, to: `${ym}-${pad(last)}T23:59:59.999`, lastDay: `${ym}-${pad(last)}` };
}

/** "December 2026" */
export const monthLabel = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};

/** The last `count` months, newest first, as YYYY-MM (this month included). */
export function recentMonths(count = 12, now: Date = new Date()): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  return out;
}

/** True when a stored date string falls in the YYYY-MM month. */
export const inMonth = (dateStr: string, ym: string): boolean => dateStr.startsWith(ym);
