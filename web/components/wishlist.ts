'use client';

import { useCallback, useEffect, useState } from 'react';

/** Hearted products (web product-group ids), kept in this browser. */
const KEY = 'hl_wish_v1';

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 200) : [];
  } catch {
    return [];
  }
}

export function useWishlist() {
  const [ids, setIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => { setIds(read()); setReady(true); }, []);
  const toggle = useCallback((id: string) => {
    const cur = read();
    const next = cur.includes(id) ? cur.filter(x => x !== id) : [id, ...cur];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
    setIds(next);
  }, []);
  return { ids, ready, toggle, has: (id: string) => ids.includes(id) };
}
