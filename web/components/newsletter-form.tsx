'use client';

import { useState } from 'react';
import { subscribeAction } from '@/app/actions/engage';
import { Arrow } from './icons';

export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; text?: string }>({ kind: 'idle' });
  return (
    <form
      className="mt-[18px]"
      onSubmit={async e => {
        e.preventDefault();
        setState({ kind: 'busy' });
        const r = await subscribeAction(email);
        setState(r.ok ? { kind: 'ok', text: r.message } : { kind: 'error', text: r.error });
        if (r.ok) setEmail('');
      }}
    >
      <div className="flex items-center gap-3 border-b border-cream/40 pb-2">
        <label htmlFor="nl-email" className="sr-only">Email</label>
        <input
          id="nl-email" type="email" required value={email} onChange={e => setEmail(e.target.value)}
          placeholder="Your email" autoComplete="email"
          className="h-11 min-w-0 flex-1 rounded-none! bg-transparent! text-base text-cream outline-none placeholder:text-cream/50"
        />
        <button disabled={state.kind === 'busy'} className="flex h-11 items-center gap-2.5 text-[15px] text-cream disabled:opacity-50">Join<Arrow /></button>
      </div>
      <p role="status" className={`mt-2 min-h-5 text-xs ${state.kind === 'error' ? 'text-goldl' : 'text-cream/60'}`}>{state.text}</p>
    </form>
  );
}
