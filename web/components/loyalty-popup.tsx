'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { loyaltyAction, requestCodeAction, verifyCodeAction } from '@/app/actions/account';

const SEEN = 'hl_loyalty_seen_v1';
const DELAY_MS = 12_000;      // decision E7b: after 10 to 15 seconds of scrolling
const SKIP = ['/checkout', '/order', '/account', '/bag'];
const input = 'w-full min-h-[48px] border border-line2 bg-cream px-4 text-[15px] outline-none focus:border-ink';

/**
 * "Shopped with us before?" (decision E7b). Once per browser, 12 seconds after the shopper starts scrolling, a small card
 * asks for their mobile number, texts a code (the same sign-in as the account page, so nobody can read someone else's
 * points), then shows their loyalty points. Never on checkout, order, account or bag pages, nor for someone signed in.
 */
export function LoyaltyPopup() {
  const path = usePathname();
  const [show, setShow] = useState(false);
  const [step, setStep] = useState<'ask' | 'code' | 'done'>('ask');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [points, setPoints] = useState<{ n: number; name: string } | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (SKIP.some(p => path.startsWith(p))) return;
    try { if (localStorage.getItem(SEEN)) return; } catch { return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      if (started.current || window.scrollY < 200) return;
      started.current = true;
      timer = setTimeout(async () => {
        const s = await loyaltyAction().catch(() => null);
        if (s && !s.signedIn) setShow(true);
      }, DELAY_MS);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); clearTimeout(timer); };
  }, [path]);

  const close = () => { setShow(false); try { localStorage.setItem(SEEN, '1'); } catch { /* private mode */ } };
  if (!show) return null;

  return (
    <div role="dialog" aria-label="Loyalty points" className="fixed inset-x-3 bottom-3 z-[70] md:inset-x-auto md:bottom-6 md:left-6 md:w-[380px]">
      <div className="fade-in rounded-[14px] bg-paper p-5 shadow-[0_24px_60px_-24px_rgba(20,16,10,.45)] ring-1 ring-line md:p-6">
        <div className="flex items-start justify-between gap-3">
          <p className="font-display text-[22px] font-medium leading-tight tracking-[-0.03em]">
            {step === 'done' ? `Welcome back${points?.name ? `, ${points.name}` : ''}` : 'Shopped with us before?'}
          </p>
          <button onClick={close} aria-label="Close" className="-mr-2 -mt-2 grid h-10 w-10 shrink-0 place-items-center text-[22px] leading-none">×</button>
        </div>
        {step === 'done' ? (
          <div className="mt-3 grid gap-4">
            <p className="text-[15px]">You have <strong>{(points?.n ?? 0).toLocaleString('en-US')}</strong> loyalty points. They work in the shop and here.</p>
            <div className="grid grid-cols-2 gap-2">
              <Link href="/offers" onClick={close} className="btn-line btn-sm w-full">See offers</Link>
              <button onClick={close} className="btn btn-sm w-full">Keep shopping</button>
            </div>
          </div>
        ) : (
          <form
            className="mt-3 grid gap-3"
            onSubmit={async e => {
              e.preventDefault(); setBusy(true); setError(null);
              if (step === 'ask') {
                const r = await requestCodeAction(phone);
                if (r.ok) setStep('code'); else setError(r.error);
              } else {
                const r = await verifyCodeAction(phone, code);
                if (r.ok) {
                  const s = await loyaltyAction();
                  setPoints({ n: s.points, name: s.name }); setStep('done');
                  try { localStorage.setItem(SEEN, '1'); } catch { /* ignore */ }
                } else setError(r.error);
              }
              setBusy(false);
            }}
          >
            <p className="text-sm text-muted">
              {step === 'ask' ? 'Enter your mobile number to see your loyalty points and offers. We text you a code, no password.' : `We texted a 6-digit code to ${phone}.`}
            </p>
            {step === 'ask' ? (
              <input aria-label="Mobile number" className={input} value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="077 123 4567" required />
            ) : (
              <input aria-label="Code" className={`${input} tracking-[0.4em]`} value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
            )}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button disabled={busy} className="btn w-full disabled:opacity-50">{busy ? 'One moment…' : step === 'ask' ? 'Text me a code' : 'Show my points'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
