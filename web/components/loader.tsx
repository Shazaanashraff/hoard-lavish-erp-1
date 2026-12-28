'use client';

import { useEffect, useRef, useState } from 'react';
import { Logo } from './logo';

/**
 * First-visit loader on Home (once per browser session), about 4.6 seconds, drawn in code.
 * A hallway drawn in thin black lines, with photos hung as posters on both walls. We walk down it toward a
 * cartoon-style shop door at the far end while a counter runs to 100. The door swings open (with a little overshoot),
 * the real home page shows through the doorway, and we walk through it into the page.
 *
 * The hallway is real 3D (CSS perspective): walls, posters and the end wall are placed once, and only the camera
 * moves (one translateZ on the scene per frame). Wall segments that pass behind the camera are hidden, because
 * browsers draw planes that cross the camera badly.
 * An inline script in the layout decides before paint whether it shows (html[data-loader]); this runs it.
 * Add ?loader to the Home URL to see it again in the same session; ?loader&slow plays it five times slower.
 */
const T0 = { walk: 3000, open: 3000, openFor: 900, enter: 3550, enterFor: 1000, rush: 3000, release: 4550, gone: 4600 };

// Posters, in the order you pass them, left wall first.
const PHOTOS = [
  '/preview/shirt-mustard.webp', '/offers/walking.webp', '/preview/shirt-sky-blue.webp', '/offers/rack.webp',
  '/models/outfit-o2.webp', '/preview/shirt-dark-olive.webp', '/offers/folded-shirts.webp', '/preview/shirt-khaki.webp',
  '/offers/leaning.webp', '/preview/shirt-black.webp', '/offers/trousers.webp', '/models/outfit-o5.webp',
  '/preview/shirt-stone.webp', '/offers/look-back.webp', '/preview/shirt-olive.webp', '/offers/flat-lay.webp',
  '/models/outfit-o7.webp', '/offers/stool.webp',
];
const M = 10;              // wall segments per side; posters hang on segments 1..9
const P = 820;             // must match the perspective in globals.css
const Z0 = 500;            // px: near end of the hallway, in front of the camera at the start

const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const out = (p: number) => 1 - Math.pow(1 - p, 3);
const inn = (p: number) => p * p * p;
// a cartoon swing: past the stop, then settles back
const back = (p: number) => { const c = 1.9; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const clamp = (p: number) => Math.max(0, Math.min(1, p));

export function Loader() {
  const ref = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const pScene = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const segs = useRef<(HTMLDivElement | null)[]>([]);
  const posts = useRef<(HTMLDivElement | null)[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const leaf = useRef<HTMLDivElement>(null);
  const fg = useRef<HTMLDivElement>(null);
  const fgScene = useRef<HTMLDivElement>(null);
  const fgEnd = useRef<HTMLDivElement>(null);
  const hole = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    if (!html.hasAttribute('data-loader')) { setGone(true); return; }
    try { sessionStorage.setItem('hl_seen', '1'); } catch { /* private mode */ }
    const el = ref.current!;
    const k = /[?&]slow/.test(location.search) ? 5 : 1;
    const T = Object.fromEntries(Object.entries(T0).map(([n, v]) => [n, v * k])) as typeof T0;
    el.style.setProperty('--k', String(k));
    if (/[?&]debug/.test(location.search)) { el.dataset.debug = ''; fg.current?.setAttribute('data-debug', ''); }
    if (/[?&]nofg/.test(location.search) && fg.current) fg.current.style.visibility = 'hidden';
    if (/[?&]noposters/.test(location.search)) el.dataset.noposters = '';
    if (/[?&]noclip/.test(location.search)) el.dataset.noclip = '';

    // Size the hallway to the screen. Recomputed if the window changes size.
    let g = { vw: 0, vh: 0, S: 0, Lz: 0, stop: 0, Hw: 0, dw: 0, inH: 0 };
    const setv = (n: string, v: string) => { el.style.setProperty(n, v); fg.current?.style.setProperty(n, v); };
    const place = () => {
      const vw = innerWidth, vh = innerHeight, phone = vw < 768;
      const W = phone ? vw * 0.36 : Math.min(vw * 0.3, 560);   // half the hallway's width
      const Hw = vh * (phone ? 0.5 : 0.66);                     // hallway height
      const S = phone ? 300 : 380;                              // length of one wall segment
      const Lz = M * S - Z0;                                    // distance from the start to the door
      const ph = Hw * 0.36, pw = ph * 0.75;                     // poster size
      const dh0 = Hw * 0.74;
      g = { vw, vh, S, Lz, stop: Lz + 60, Hw, dw: dh0 / 2, inH: dh0 * 1.06 - (dh0 / 2) * 0.06 };
      setv('--hw', `${Hw}px`);
      setv('--seg', `${S}px`);
      setv('--pw', `${pw}px`);
      setv('--ph', `${ph}px`);
      setv('--ww', `${W * 2}px`);
      const dh = Hw * 0.74;
      setv('--dh', `${dh}px`);
      setv('--dw', `${dh / 2}px`);
      segs.current.forEach((s, i) => {
        if (!s) return;
        const side = i < M ? -1 : 1, j = i % M;
        const zc = Z0 - S * (j + 0.5);
        s.style.transform = `translate(-50%, -50%) translate3d(${side * W}px, 0, ${zc}px) rotateY(${side < 0 ? 90 : -90}deg)`;
      });
      // Posters hang straight in the scene (not inside a wall), hinged at their near edge and turned 36 degrees out
      // from the wall so they face you as you walk up.
      posts.current.forEach((po, i) => {
        if (!po) return;
        const side = i < M ? -1 : 1, j = i % M;
        const zH = Z0 - S * j - S * 0.3;
        const y = -0.06 * ph + (((j * 37) % 5) - 2) * 0.006 * S;
        po.style.transform = `translate3d(${side * W}px, ${y}px, ${zH}px) rotateY(${side < 0 ? 54 : -54}deg)`;
      });
      const endT = `translate(-50%, -50%) translate3d(0, 0, ${-Lz}px)`;
      if (end.current) end.current.style.transform = endT;
      if (fgEnd.current) fgEnd.current.style.transform = endT;
    };
    place();

    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      if (innerWidth !== g.vw || innerHeight !== g.vh) place();
      const t = now - t0;
      const walk = ease(clamp(t / T.walk));
      const enter = inn(clamp((t - T.enter) / T.enterFor));
      const cam = walk * g.stop + enter * (P - 90);
      const tf = `translateZ(${cam}px)`;
      if (scene.current) scene.current.style.transform = tf;
      if (pScene.current) pScene.current.style.transform = tf;
      if (fgScene.current) fgScene.current.style.transform = tf;
      const op = clamp((t - T.open) / T.openFor);
      if (leaf.current) leaf.current.style.transform = `rotateY(${back(op) * 74}deg)`;
      if (count.current) count.current.textContent = String(Math.round(walk * 100)).padStart(3, '0');
      // Once the door starts to open, the doorway is a hole in the loader: the real home page shows through it, and
      // walking through makes the hole fill the screen. The door leaf sits on its own layer above, so it stays drawn.
      if (t >= T.open && hole.current) {
        if (!html.hasAttribute('data-loader-open')) html.setAttribute('data-loader-open', '');
        // the doorway's place on screen, read from the door layer itself
        const r = hole.current.getBoundingClientRect();
        if (!('noclip' in el.dataset)) el.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${r.left}px ${r.top}px, ${r.right}px ${r.top}px, ${r.right}px ${r.bottom}px, ${r.left}px ${r.bottom}px, ${r.left}px ${r.top}px)`;
        const zr = cam - g.Lz;
        if (fg.current) fg.current.style.opacity = String(1 - clamp((zr - 420) / 200));
      }
      // hide the wall segments that have passed the camera
      for (let i = 0; i < 2 * M; i++) {
        const s = segs.current[i];
        if (!s) continue;
        const near = Z0 - g.S * (i % M) + cam;
        s.style.visibility = near > P - 60 ? 'hidden' : 'visible';
        const po = posts.current[i];
        if (po) po.style.visibility = near - g.S * 0.3 > P - 60 ? 'hidden' : 'visible';
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const timers = [
      window.setTimeout(() => { el.dataset.stage = 'rush'; }, T.rush),
      window.setTimeout(() => { html.removeAttribute('data-loader'); html.removeAttribute('data-loader-open'); }, T.release),
      window.setTimeout(() => setGone(true), T.gone),
    ];
    return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); html.removeAttribute('data-loader-open'); };
  }, []);

  if (gone) return null;
  const half = PHOTOS.length / 2;
  const leafSvg = (
    <svg viewBox="0 0 100 200" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1.5" y="1.5" width="97" height="197" rx="3" fill="var(--color-cream)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <rect x="15" y="16" width="70" height="66" rx="5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <rect x="15" y="100" width="70" height="84" rx="5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <circle cx="84" cy="94" r="4.5" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <path d="M36 34 L50 24 L64 34" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <rect x="30" y="34" width="40" height="18" rx="2.5" fill="var(--color-cream)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <text x="50" y="46.5" textAnchor="middle" fontSize="9" letterSpacing="1.6" fill="currentColor" stroke="none"
        style={{ fontFamily: 'var(--font-mono, ui-monospace, monospace)' }}>OPEN</text>
    </svg>
  );
  return (
    <>
    <div ref={ref} className="ld" data-stage="in" aria-hidden>
      <div ref={scene} className="ld-scene">
        {Array.from({ length: 2 * M }, (_, i) => (
          <div key={i} ref={n => { segs.current[i] = n; }} className="ld-seg" />
        ))}
        <div ref={end} className="ld-end">
          <div className="ld-sign"><Logo className="text-[10px] md:text-[12px]" /></div>
          <div className="ld-frame">
          </div>
        </div>
      </div>
      {/* posters get a 3D scene of their own, drawn over the walls, so the browser never has to sort them against the wall lines */}
      <div ref={pScene} className="ld-scene">
        {Array.from({ length: 2 * M }, (_, i) => {
          const side = i < M ? 'l' : 'r', j = i % M;
          const src = j > 0 ? PHOTOS[(side === 'l' ? 0 : half) + j - 1] : undefined;
          if (!src) return null;
          return (
            <div key={i} ref={n => { posts.current[i] = n; }} className="ld-post" data-side={side}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span><img src={src} alt="" decoding="async" /></span>
            </div>
          );
        })}
      </div>
      <div className="ld-top">
        <span className="mono">Shirts · Pants · Linen</span>
        <Logo className="text-[12px] md:text-[13px]" />
        <span className="mono">Sri Lanka</span>
      </div>
      <div className="ld-mid"><span ref={count} className="count">000</span></div>
    </div>
    {/* the door leaf, on a layer of its own above the loader so the doorway hole doesn't cut it away */}
    <div ref={fg} className="ld-fg" aria-hidden>
      <div ref={fgScene} className="ld-scene">
        <div ref={fgEnd} className="ld-end">
          <div className="ld-frame">
            <div ref={hole} className="ld-way ld-hole" />
            <div ref={leaf} className="ld-leaf">{leafSvg}</div>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
