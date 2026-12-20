/** LKR display, same format as the POS (utils/formatters.ts) without the decimals shoppers don't need. */
export function formatLKR(n: number, opts: { decimals?: boolean } = {}): string {
  const d = opts.decimals ? 2 : 0;
  return `Rs ${n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}
