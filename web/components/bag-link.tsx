'use client';

import Link from 'next/link';
import { useCart } from './cart';

export function BagLink() {
  const { count, ready } = useCart();
  return (
    <Link href="/bag" aria-label={`Shopping bag${ready && count ? `, ${count} items` : ''}`} className="relative inline-flex items-center gap-1.5">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" />
      </svg>
      <span>Bag</span>
      {ready && count > 0 && (
        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-neutral-900 px-1.5 text-[11px] font-medium leading-5 text-white">{count}</span>
      )}
    </Link>
  );
}
