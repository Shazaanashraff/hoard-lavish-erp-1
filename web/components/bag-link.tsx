'use client';

import Link from 'next/link';
import { useCart } from './cart';

export function BagLink({ className = '' }: { className?: string }) {
  const { count, ready } = useCart();
  return (
    <Link href="/bag" aria-label={`Shopping bag${ready && count ? `, ${count} items` : ''}`} className={className}>
      Bag{ready && count > 0 ? <span aria-hidden>&nbsp;({count})</span> : null}
    </Link>
  );
}
