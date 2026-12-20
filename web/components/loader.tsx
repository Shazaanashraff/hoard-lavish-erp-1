'use client';

import { useEffect, useRef, useState } from 'react';
import { Logo } from './logo';

/**
 * First-visit loader on Home (once per browser session): the name sits in the middle of a dark screen while a thin
 * line fills, then a rounded shape rises and opens into the hero, and the name glides into the logo spot.
 * An inline script in the layout decides before paint whether it shows (html[data-loader]); this runs it.
 */
export function Loader() {
  const ref = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    if (!html.hasAttribute('data-loader')) { setGone(true); return; }
    try { sessionStorage.setItem('hl_seen', '1'); } catch { /* private mode */ }
    const el = ref.current!;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => {
      const logo = document.querySelector('[data-logo]')?.getBoundingClientRect();
      if (logo) {
        el.style.setProperty('--lx', `${logo.left}px`);
        el.style.setProperty('--ly', `${logo.top + logo.height / 2}px`);
      }
      el.dataset.stage = 'open';
    }, 1450));
    timers.push(window.setTimeout(() => { html.removeAttribute('data-loader'); el.dataset.stage = 'done'; }, 2750));
    timers.push(window.setTimeout(() => setGone(true), 3300));
    return () => timers.forEach(clearTimeout);
  }, []);

  if (gone) return null;
  return (
    <div ref={ref} className="ld" data-stage="line" aria-hidden>
      <div className="ld-bar absolute inset-x-5 bottom-10 h-px bg-cream/15 md:inset-x-12 md:bottom-12">
        <div className="ld-line h-px bg-cream" />
      </div>
      <div className="ld-dome" />
      <div className="ld-mark"><Logo className="text-[14px] md:text-[16px]" /></div>
    </div>
  );
}
