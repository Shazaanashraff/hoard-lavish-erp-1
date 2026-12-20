'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { lookupOrderAction } from '@/app/actions/account';

/** Order number + the phone number on the order. `goTo` sends the shopper to the order page afterwards. */
export function OrderLookupForm({ initialNumber = '', goTo = false }: { initialNumber?: string; goTo?: boolean }) {
  const router = useRouter();
  const [number, setNumber] = useState(initialNumber);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="max-w-sm space-y-3"
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await lookupOrderAction(number, phone);
        if (!r.ok) { setError(r.error); setBusy(false); return; }
        const n = /^\d+$/.test(number.trim()) ? `WEB-${number.trim()}` : number.trim().toUpperCase().replace(/^#/, '');
        if (goTo) router.push(`/order/${n}`); else router.refresh();
      }}
    >
      <label className="block text-sm">Order number
        <input value={number} onChange={e => setNumber(e.target.value)} placeholder="WEB-1001" required autoCapitalize="characters"
          className="mt-1 w-full min-h-[50px] border border-line2 px-4 text-[15px] uppercase outline-none focus:border-ink" />
      </label>
      <label className="block text-sm">Phone number on the order
        <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="077 123 4567" inputMode="tel" autoComplete="tel" required
          className="mt-1 w-full min-h-[50px] border border-line2 px-4 text-[15px] outline-none focus:border-ink" />
      </label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button disabled={busy} className="btn disabled:opacity-50">{busy ? 'Looking…' : 'Find my order'}</button>
    </form>
  );
}
