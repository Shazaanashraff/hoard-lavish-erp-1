'use client';

import { useState } from 'react';
import { giftCardBalanceAction } from '@/app/actions/engage';
import { formatLKR } from '@/lib/money';

export function BalanceChecker() {
  const [code, setCode] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex max-w-md gap-2"
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        const r = await giftCardBalanceAction(code);
        setResult(r.ok
          ? { ok: true, text: `Balance: ${formatLKR(r.balance, { decimals: true })}${r.expiresAt ? ` · valid until ${new Date(r.expiresAt).toLocaleDateString('en-LK', { dateStyle: 'medium' })}` : ''}` }
          : { ok: false, text: r.error });
        setBusy(false);
      }}
    >
      <div className="min-w-0 flex-1">
        <input value={code} onChange={e => setCode(e.target.value)} aria-label="Gift card code" placeholder="Gift card code" required
          className="w-full min-h-[50px] border border-line2 px-4 text-[15px] uppercase outline-none focus:border-ink" />
        {result && <p role="status" className={`mt-2 text-sm ${result.ok ? 'text-ink' : 'text-danger'}`}>{result.text}</p>}
      </div>
      <button disabled={busy} className="btn disabled:opacity-50">Check</button>
    </form>
  );
}
