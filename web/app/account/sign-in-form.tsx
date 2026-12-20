'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { requestCodeAction, verifyCodeAction } from '@/app/actions/account';

const input = 'w-full border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900';

export function SignInForm() {
  const router = useRouter();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="max-w-sm space-y-3"
      onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        if (step === 'phone') {
          const r = await requestCodeAction(phone);
          if (r.ok) setStep('code'); else setError(r.error);
        } else {
          const r = await verifyCodeAction(phone, code, name);
          if (r.ok) router.refresh(); else setError(r.error);
        }
        setBusy(false);
      }}
    >
      {step === 'phone' ? (
        <label className="block text-sm">Mobile number
          <input className={`${input} mt-1`} value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="077 123 4567" required />
        </label>
      ) : (
        <>
          <p className="text-sm text-neutral-600">We texted a 6-digit code to {phone}.</p>
          <label className="block text-sm">Code
            <input className={`${input} mt-1 tracking-[0.4em]`} value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
          </label>
          <label className="block text-sm">Your name <span className="text-neutral-500">(if you’re new)</span>
            <input className={`${input} mt-1`} value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
          </label>
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex items-center gap-3">
        <button disabled={busy} className="bg-neutral-900 px-5 py-2.5 text-sm text-white disabled:opacity-50">{step === 'phone' ? 'Text me a code' : 'Sign in'}</button>
        {step === 'code' && <button type="button" onClick={() => { setStep('phone'); setCode(''); setError(null); }} className="text-sm underline">Use a different number</button>}
      </div>
    </form>
  );
}
