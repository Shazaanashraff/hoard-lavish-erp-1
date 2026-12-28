'use client';

import { useEffect, useRef, useState } from 'react';
import { Logo } from './logo';

/**
 * First-visit loader on Home (once per browser session), about 4.2 seconds, drawn in code.
 * Motion taken frame by frame from the Dribbble "Per Appelgren" shot: a corridor of photos on two walls that meet at a
 * vanishing point in the middle of the screen. The photos stream out of the distance toward the viewer and pass the
 * camera at the edges, while a counter runs to 100 in the middle. At 100 the stream speeds up, the photos rush past
 * and the page opens behind it.
 *
 * Positions are set per frame (requestAnimationFrame), not by CSS keyframes, so the stream is continuous.
 * An inline script in the layout decides before paint whether it shows (html[data-loader]); this runs it.
 * Add ?loader to the Home URL to see it again in the same session; ?loader&slow plays it five times slower.
 */
const T0 = { count: 2800, rush: 2900, release: 3500, gone: 4200 };

// Photos for the corridor, in the order they appear. Cut-outs and stock photos both sit on a tinted card.
const PHOTOS = [
  '/preview/shirt-mustard.webp', '/offers/walking.webp', '/preview/shirt-sky-blue.webp', '/offers/rack.webp',
  '/models/outfit-o2.webp', '/preview/shirt-dark-olive.webp', '/offers/folded-shirts.webp', '/preview/shirt-khaki.webp',
  '/offers/leaning.webp', '/preview/shirt-black.webp', '/offers/trousers.webp', '/models/outfit-o5.webp',
  '/preview/shirt-stone.webp', '/offers/look-back.webp', '/preview/shirt-olive.webp', '/offers/flat-lay.webp',
  '/models/outfit-o7.webp', '/offers/stool.webp',
];
const N = PHOTOS.length;
const FAR = -2600;   // px: where a photo first appears
const NEAR = 520;    // px: where it has passed the camera
const LAP = 3000;    // ms for one photo to travel the corridor at cruising speed

export function Loader() {
  const ref = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    if (!html.hasAttribute('data-loader')) { setGone(true); return; }
    try { sessionStorage.setItem('hl_seen', '1'); } catch { /* private mode */ }
    const el = ref.current!;
    const k = /[?&]slow/.test(location.search) ? 5 : 1;
    const T = { count: T0.count * k, rush: T0.rush * k, release: T0.release * k, gone: T0.gone * k };
    el.style.setProperty('--k', String(k));
    const timers: number[] = [];
    let raf = 0;
    let pos = 0.35;          // how far along the corridor the stream is (in laps), so it starts already filled
    let last = performance.now();
    const t0 = last;

    // Each photo keeps its wall (left or right), height and slight tilt; only its depth changes.
    const layout = PHOTOS.map((_, i) => ({
      side: i % 2 === 0 ? -1 : 1,
      y: ((i * 37) % 11 - 5) * 0.9,          // svh, small up and down variation
      lean: ((i * 53) % 7 - 3) * 0.6,         // degrees of extra turn so the walls aren't too regular
      off: i / N,
    }));

    const frame = (now: number) => {
      const t = now - t0;
      const dt = Math.min(64, now - last);
      last = now;
      // cruising speed, then the rush at 100: up to 5x faster
      const rush = t < T.rush ? 1 : 1 + Math.min(4, ((t - T.rush) / (450 * k)) ** 2 * 4);
      pos += (dt / (LAP * k)) * rush;

      const p = Math.min(1, t / T.count);
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      if (count.current) count.current.textContent = String(Math.round(e * 100)).padStart(3, '0');

      const vw = innerWidth;
      const vh = innerHeight;
      const wall = vw * (vw < 768 ? 0.27 : 0.3);
      for (let i = 0; i < N; i++) {
        const c = cards.current[i];
        if (!c) continue;
        const L = layout[i]!;
        const d = (pos + L.off) % 1;                 // 0 = far end, 1 = past the camera
        const z = FAR + d * (NEAR - FAR);
        const fade = Math.min(1, d / 0.16);          // comes out of the haze at the far end
        c.style.transform =
          `translate(-50%, -50%) translate3d(${L.side * wall}px, ${(L.y * vh) / 100}px, ${z}px) rotateY(${-L.side * (34 + L.lean)}deg)`;
        c.style.opacity = String(fade);
        c.style.zIndex = String(Math.round(d * 100));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    timers.push(window.setTimeout(() => { el.dataset.stage = 'rush'; }, T.rush));
    timers.push(window.setTimeout(() => html.removeAttribute('data-loader'), T.release));
    timers.push(window.setTimeout(() => setGone(true), T.gone));
    return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
  }, []);

  if (gone) return null;
  return (
    <div ref={ref} className="ld" data-stage="in" aria-hidden>
      <div className="ld-scene">
        {PHOTOS.map((src, i) => (
          <div key={src} ref={n => { cards.current[i] = n; }} className="ld-p" style={{ opacity: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" decoding="async" />
          </div>
        ))}
      </div>
      <div className="ld-top">
        <span className="mono">Shirts · Pants · Linen</span>
        <Logo className="text-[12px] md:text-[13px]" />
        <span className="mono">Sri Lanka</span>
      </div>
      <div className="ld-mid">
        <span ref={count} className="count">000</span>
        <span className="mono">Linen, made for the heat</span>
      </div>
    </div>
  );
}
