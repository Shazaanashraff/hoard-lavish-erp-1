/**
 * Photo space for a product with no photos yet: a soft tint in the product's colour with a line drawing of the
 * garment. Real photos uploaded in the POS replace it automatically.
 */
const SHAPES: Record<string, string> = {
  shirt: 'M35 18 50 24 65 18 82 30 74 44 68 40 68 84 32 84 32 40 26 44 18 30Z M50 24V84 M44 20 50 30 56 20',
  pant: 'M32 14H68L72 86H56L50 40 44 86H28Z M32 22H68',
  tee: 'M37 18Q50 27 63 18L84 30 76 44 68 40 68 84 32 84 32 40 24 44 16 30Z',
  short: 'M30 26H70L74 68H54L50 46 46 68H26Z M30 34H70',
  kurta: 'M38 12 50 18 62 12 78 24 72 36 66 33 68 90 32 90 34 33 28 36 22 24Z M50 18V46',
  card: 'M18 32H82V70H18Z M18 42H82',
};

export const SWATCH: Record<string, string> = {
  sand: '#D8C6A3', olive: '#7D7F5C', navy: '#2E3A55', stone: '#BDB4A4', rust: '#A65A3A', black: '#232326', ecru: '#EFE8DA',
  white: '#F7F5F0', grey: '#9A9893', gray: '#9A9893', blue: '#4A6283', green: '#5E7155', brown: '#6E5440', beige: '#D9C9AE',
  cream: '#EFE7D6', maroon: '#6B2B2B', red: '#A8433A', khaki: '#A88B67', charcoal: '#3A3A3C',
  mustard: '#C99A2E', 'dark olive': '#4F5233', 'sky blue': '#9DB9D9',
};
const TINT: Record<string, string> = {
  sand: '#EDE3CF', olive: '#DCDCC8', navy: '#D5D9E2', stone: '#E6E1D7', rust: '#EBD6C9', black: '#D9D7D3', ecru: '#F2ECDF', khaki: '#E7DFD3',
};

export function swatchFor(color: string): string {
  return SWATCH[color.trim().toLowerCase()] ?? '#C9C2B6';
}

export function shapeFor(title: string): keyof typeof SHAPES {
  const t = title.toLowerCase();
  if (t.includes('kurta')) return 'kurta';
  if (t.includes('short')) return 'short';
  if (t.includes('pant') || t.includes('trouser') || t.includes('chino') || t.includes('jean')) return 'pant';
  if (t.includes('tee') || t.includes('t-shirt') || t.includes('polo')) return 'tee';
  if (t.includes('gift')) return 'card';
  return 'shirt';
}

export function Garment({ title, color, size = '46%', dark = false, className = '' }: {
  title: string; color?: string; size?: string; dark?: boolean; className?: string;
}) {
  const tint = dark ? undefined : TINT[(color ?? '').trim().toLowerCase()] ?? '#E6E1D7';
  return (
    <div aria-hidden className={`grid h-full w-full place-items-center ${className}`} style={tint ? { background: tint } : undefined}>
      <svg viewBox="0 0 100 100" style={{ width: size, height: 'auto' }} fill="none" stroke={dark ? '#F4F0E9' : '#1B1F27'}
        strokeOpacity={dark ? 0.16 : 0.32} strokeWidth={dark ? 0.9 : 1.4} strokeLinejoin="round">
        <path d={SHAPES[shapeFor(title)]} />
      </svg>
    </div>
  );
}
