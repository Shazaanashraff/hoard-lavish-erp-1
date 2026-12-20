'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/** The shopping bag: product ids and quantities only, in this browser (localStorage). Prices always come from the server. */
export interface BagLine { productId: string; quantity: number }

interface CartApi {
  lines: BagLine[];
  count: number;
  ready: boolean;
  add: (productId: string, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
}

const KEY = 'hl_bag_v1';
const MAX = 10;
const Ctx = createContext<CartApi | null>(null);

function read(): BagLine[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter(l => typeof l?.productId === 'string' && Number.isInteger(l?.quantity) && l.quantity > 0).slice(0, 40)
      : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<BagLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setLines(read());
    setReady(true);
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setLines(read()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const commit = useCallback((next: BagLine[]) => {
    setLines(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: bag lives for this visit only */ }
  }, []);

  const api = useMemo<CartApi>(() => ({
    lines,
    count: lines.reduce((s, l) => s + l.quantity, 0),
    ready,
    add: (productId, quantity = 1) => {
      const cur = read();
      const hit = cur.find(l => l.productId === productId);
      if (hit) hit.quantity = Math.min(MAX, hit.quantity + quantity);
      else cur.push({ productId, quantity: Math.min(MAX, quantity) });
      commit(cur);
    },
    setQuantity: (productId, quantity) =>
      commit(read().map(l => (l.productId === productId ? { ...l, quantity: Math.max(1, Math.min(MAX, quantity)) } : l))),
    remove: productId => commit(read().filter(l => l.productId !== productId)),
    clear: () => commit([]),
  }), [lines, ready, commit]);

  return <Ctx value={api}>{children}</Ctx>;
}

export function useCart(): CartApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart must be used inside <CartProvider>');
  return c;
}
