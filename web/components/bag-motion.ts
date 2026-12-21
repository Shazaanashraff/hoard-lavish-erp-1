'use client';

/**
 * The "add to bag" micro-animation. flyToBag() lifts a small picture of the item off the button, sends it along a
 * curve to the Bag link in the header (following it live if the header is still sliding in), and tells the Bag link
 * it has landed so the bag glyph can gulp and the count roll up. No library: one element, requestAnimationFrame.
 * With reduced motion there is no flight, only the landing signal.
 */
export const BAG_LANDED = 'hl:bag-landed';
export const REVEAL_HEADER = 'hl:reveal-header';

interface FlyOptions { image?: string | null; color?: string | null; delay?: number }

function target(): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>('[data-bag-target]'));
  return all.find(el => el.getClientRects().length > 0) ?? null;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function flyToBag(from: Element | null, opts: FlyOptions = {}): void {
  if (typeof window === 'undefined') return;
  const land = () => window.dispatchEvent(new CustomEvent(BAG_LANDED));
  window.dispatchEvent(new CustomEvent(REVEAL_HEADER));
  const to = target();
  if (!from || !to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { land(); return; }

  const size = 64;
  const s = from.getBoundingClientRect();
  const sx = s.left + s.width / 2, sy = s.top + s.height / 2;
  const chip = document.createElement('div');
  chip.setAttribute('aria-hidden', 'true');
  Object.assign(chip.style, {
    position: 'fixed', left: '0', top: '0', width: `${size}px`, height: `${size}px`, zIndex: '90', pointerEvents: 'none',
    borderRadius: '16px', background: '#FBF9F5', border: '1px solid #E2DBCF', overflow: 'hidden',
    boxShadow: '0 18px 36px -14px rgba(20,16,10,.45)', willChange: 'transform, opacity',
    transform: `translate(${sx - size / 2}px, ${sy - size / 2}px) scale(.6)`, opacity: '0',
  } as Partial<CSSStyleDeclaration>);
  if (opts.image) {
    const img = document.createElement('img');
    img.src = opts.image; img.alt = '';
    Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'contain', padding: '4px' } as Partial<CSSStyleDeclaration>);
    chip.appendChild(img);
  } else {
    const dot = document.createElement('div');
    Object.assign(dot.style, { width: '100%', height: '100%', background: opts.color || '#151412' } as Partial<CSSStyleDeclaration>);
    chip.appendChild(dot);
  }
  document.body.appendChild(chip);

  const DUR = 760;
  const wait = opts.delay ?? 0;
  const t0 = performance.now() + wait;
  const frame = (now: number) => {
    const raw = (now - t0) / DUR;
    if (raw < 0) { requestAnimationFrame(frame); return; }
    const t = Math.min(1, raw);
    const e = ease(t);
    const live = (target() ?? to).getBoundingClientRect();
    const ex = live.left + live.width / 2, ey = live.top + live.height / 2;
    // quadratic curve: it rises above the straight line before dropping into the bag
    const cx = sx + (ex - sx) * 0.25, cy = Math.min(sy, ey) - 150;
    const x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx + e * e * ex;
    const y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy + e * e * ey;
    const scale = t < 0.18 ? 0.6 + (t / 0.18) * 0.5 : 1.1 - ((t - 0.18) / 0.82) * 0.98;
    const rot = -16 * Math.sin(Math.PI * t);
    chip.style.opacity = String(t < 0.1 ? t / 0.1 : t > 0.92 ? Math.max(0, (1 - t) / 0.08) : 1);
    chip.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px) scale(${Math.max(0.12, scale)}) rotate(${rot}deg)`;
    if (t < 1) requestAnimationFrame(frame);
    else { chip.remove(); land(); }
  };
  requestAnimationFrame(frame);
}
