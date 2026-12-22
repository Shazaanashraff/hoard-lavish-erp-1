'use client';

import Link from 'next/link';
import { useEffect, useState, type MouseEvent } from 'react';
import { useCart } from './cart';
import { BAG_LANDED } from './bag-motion';
import { openBag } from './bag-panel';
import { usePathname } from 'next/navigation';

/**
 * Header "Bag" link with a small bag glyph. When an item lands (see bag-motion.ts) the glyph gulps: it squashes, the
 * handle lifts, a ring ripples out, and the count rolls up. All of it is CSS keyframes keyed to `tick`.
 */
export function BagLink({ className = '' }: { className?: string }) {
  const { count, ready } = useCart();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick(t => t + 1);
    window.addEventListener(BAG_LANDED, on);
    return () => window.removeEventListener(BAG_LANDED, on);
  }, []);
  const path = usePathname();
  const n = ready ? count : 0;
  // A plain click opens the slide-in bag; a new-tab click, or a click on the bag or checkout page, follows the link.
  const onClick = (e: MouseEvent) => {
    if (path === '/bag' || path === '/checkout' || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); openBag();
  };
  return (
    <Link href="/bag" onClick={onClick} data-bag-target aria-label={`Shopping bag${n ? `, ${n} items` : ''}`} className={`inline-flex items-center gap-1.5 ${className}`}>
      <span key={`g${tick}`} className={`relative inline-grid h-[18px] w-[18px] place-items-center ${tick ? 'bag-gulp' : ''}`} aria-hidden>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path className="bag-handle" d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8" />
          <path d="M5 8h14l-1 12.2a1 1 0 0 1-1 .8H7a1 1 0 0 1-1-.8L5 8Z" />
        </svg>
        {tick > 0 && <span className="bag-ring pointer-events-none absolute inset-0 rounded-full border border-current" />}
      </span>
      <span>Bag</span>
      {n > 0 && (
        <span aria-hidden className="inline-block overflow-hidden align-bottom leading-5">
          <span key={n} className={`inline-block tabular-nums ${tick ? 'bag-count' : ''}`}>({n})</span>
        </span>
      )}
    </Link>
  );
}
