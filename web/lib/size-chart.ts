/**
 * Universal size chart + find-my-size helper (decision B9). Rows can be replaced from the POS
 * (web_content_blocks, placement 'size_chart'); until the owner confirms real measurements the default
 * below is a common menswear guide. All values are body measurements.
 */
export interface SizeRow {
  size: string;
  chestCm: string;
  waistCm: string;
  heightCm: [number, number];
  weightKg: [number, number];
}

export const DEFAULT_SIZE_CHART: SizeRow[] = [
  { size: 'S',   chestCm: '90–95',   waistCm: '74–79', heightCm: [160, 170], weightKg: [50, 62] },
  { size: 'M',   chestCm: '96–101',  waistCm: '80–85', heightCm: [165, 175], weightKg: [60, 72] },
  { size: 'L',   chestCm: '102–107', waistCm: '86–91', heightCm: [170, 180], weightKg: [70, 82] },
  { size: 'XL',  chestCm: '108–113', waistCm: '92–97', heightCm: [175, 185], weightKg: [80, 93] },
  { size: 'XXL', chestCm: '114–121', waistCm: '98–105', heightCm: [178, 190], weightKg: [90, 108] },
];

const mid = ([a, b]: [number, number]) => (a + b) / 2;

/**
 * Closest row to the shopper's height and weight. Weight decides more than height (it drives chest
 * and waist), so it counts double. Returns the best size and, when the shopper sits between two,
 * the next size up as an alternative ("if you like it relaxed").
 */
export function recommendSize(
  heightCm: number,
  weightKg: number,
  chart: SizeRow[] = DEFAULT_SIZE_CHART,
): { size: string; alternative: string | null } | null {
  if (!(heightCm >= 120 && heightCm <= 230) || !(weightKg >= 30 && weightKg <= 250) || chart.length === 0) return null;
  const score = (r: SizeRow) =>
    Math.abs(heightCm - mid(r.heightCm)) / 5 + (2 * Math.abs(weightKg - mid(r.weightKg))) / 6;
  const ranked = chart.map((r, i) => ({ r, i, s: score(r) })).sort((a, b) => a.s - b.s);
  const best = ranked[0];
  const next = chart[best.i + 1];
  const between = ranked[1] && ranked[1].s - best.s < 0.6;
  return { size: best.r.size, alternative: between && next ? next.size : null };
}
