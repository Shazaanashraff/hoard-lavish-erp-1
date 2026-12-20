'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function SearchBox({ initial }: { initial: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  return (
    <form role="search" className="flex max-w-lg gap-2" onSubmit={e => { e.preventDefault(); router.push(`/search?q=${encodeURIComponent(q.trim())}`); }}>
      <input
        type="search" value={q} onChange={e => setQ(e.target.value)} autoFocus placeholder="Search products" aria-label="Search products"
        className="min-w-0 flex-1 min-h-[50px] border border-line2 px-4 text-[15px] outline-none focus:border-ink"
      />
      <button className="btn">Search</button>
    </form>
  );
}
