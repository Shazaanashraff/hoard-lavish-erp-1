'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Logo } from './logo';

/**
 * First-visit loader on Home (once per browser session), about 4.6 seconds, drawn in code (design ref: Dribbble
 * "Per Appelgren" gallery intro). A light gallery of shirt photos hangs in 3D and drifts while a counter runs to 100.
 * Then the middle photo pushes through the screen and goes dark like the hero, the others fly past the camera, and the
 * page opens behind it as the name glides into the header logo.
 *
 * A short film can replace the panels later (see PANELS: swap the middle one for a <video>).
 * An inline script in the layout decides before paint whether it shows (html[data-loader]); this runs it.
 * Add ?loader to the Home URL to see it again in the same session.
 */
const T = { count: 2900, open: 3000, release: 3800, done: 4100, gone: 4700 };

// x / y in vw / svh, z in px, ry in degrees. The first entry is the middle photo that opens into the page.
const PANELS = [
  { img: 'dark-olive', x: 0, y: 0, z: 0, ry: 0, c: true },
  { img: 'mustard', x: -27, y: -8, z: -240, ry: 22 },
  { img: 'sky-blue', x: 28, y: 9, z: -260, ry: -22 },
  { img: 'khaki', x: -14, y: 20, z: -60, ry: 11 },
  { img: 'stone', x: 15, y: -20, z: -90, ry: -11 },
  { img: 'olive', x: -44, y: 14, z: -620, ry: 32 },
  { img: 'black', x: 45, y: -14, z: -640, ry: -32 },
];

export function Loader() {
  const ref = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    if (!html.hasAttribute('data-loader')) { setGone(true); return; }
    try { sessionStorage.setItem('hl_seen', '1'); } catch { /* private mode */ }
    const el = ref.current!;
    const timers: number[] = [];
    let raf = 0;

    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / T.count);
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      if (count.current) count.current.textContent = String(Math.round(e * 100)).padStart(3, '0');
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    timers.push(window.setTimeout(() => {
      // where the header logo is, so the name can glide into it; how far the middle photo must grow to cover the screen
      const logo = document.querySelector('[data-logo]')?.getBoundingClientRect();
      if (logo) {
        el.style.setProperty('--lx', `${logo.left}px`);
        el.style.setProperty('--ly', `${logo.top + logo.height / 2}px`);
      }
      const mid = el.querySelector('[data-c]')?.getBoundingClientRect();
      if (mid && mid.width > 0 && mid.height > 0) {
        el.style.setProperty('--k', String(Math.max(innerWidth / mid.width, innerHeight / mid.height) * 1.04));
      }
      el.dataset.stage = 'open';
    }, T.open));
    timers.push(window.setTimeout(() => html.removeAttribute('data-loader'), T.release));
    timers.push(window.setTimeout(() => { el.dataset.stage = 'done'; }, T.done));
    timers.push(window.setTimeout(() => setGone(true), T.gone));
    return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
  }, []);

  if (gone) return null;
  return (
    <div ref={ref} className="ld" data-stage="in" aria-hidden>
      <div className="ld-scene">
        {PANELS.map((p, i) => (
          <div
            key={p.img} className="ld-p" {...(p.c ? { 'data-c': '' } : {})}
            style={{ '--x': p.x, '--y': p.y, '--z': `${p.z}px`, '--ry': `${p.ry}deg`, '--i': i } as CSSProperties}
          >
            <div className="ld-pi">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/preview/shirt-${p.img}.webp`} alt="" decoding="async" />
            </div>
          </div>
        ))}
      </div>
      <div className="ld-mark"><Logo className="text-[14px] md:text-[16px]" /></div>
      <div className="ld-meta">
        <span className="mono">Menswear · Sri Lanka</span>
        <span ref={count} className="count">000</span>
      </div>
    </div>
  );
}
