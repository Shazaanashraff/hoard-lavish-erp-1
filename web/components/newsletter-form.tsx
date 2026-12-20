'use client';

import { useState } from 'react';
import { subscribeAction } from '@/app/actions/engage';

export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; text?: string }>({ kind: 'idle' });
  return (
    <form
      className="flex max-w-sm flex-col gap-2"
      onSubmit={async e => {
        e.preventDefault();
        setState({ kind: 'busy' });
        const r = await subscribeAction(email);
        setState(r.ok ? { kind: 'ok', text: r.message } : { kind: 'error', text: r.error });
        if (r.ok) setEmail('');
      }}
    >
      <label htmlFor="nl-email" className="text-sm font-medium text-neutral-900">New arrivals, first</label>
      <div className="flex gap-2">
        <input
          id="nl-email" type="email" required value={email} onChange={e => setEmail(e.target.value)}
          placeholder="you@email.com" autoComplete="email"
          className="min-w-0 flex-1 border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900"
        />
        <button disabled={state.kind === 'busy'} className="bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50">Join</button>
      </div>
      <p role="status" className={`min-h-5 text-xs ${state.kind === 'error' ? 'text-red-600' : 'text-neutral-500'}`}>{state.text}</p>
    </form>
  );
}
