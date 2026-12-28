'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { placeOrderAction } from '@/app/actions/checkout';
import { readCodes, saveCodes } from '@/app/bag/bag-view';
import { useCart } from '@/components/cart';
import { currentTouch, trackWithAttribution } from '@/components/track';
import { useQuote } from '@/components/use-quote';
import { PAYMENT_LABELS, type Fulfilment, type PaymentMethod } from '@/lib/checkout-core';
import { SL_DISTRICTS } from '@/lib/districts';
import { formatLKR } from '@/lib/money';

const input = 'w-full min-h-[50px] rounded-[10px] border border-line2 bg-paper px-4 py-3 text-[15px] outline-none focus:border-ink';

export function CheckoutForm({ pickupEnabled }: { pickupEnabled: boolean }) {
  const router = useRouter();
  const cart = useCart();
  const [fulfilment, setFulfilment] = useState<Fulfilment>('DELIVERY');
  const [payment, setPayment] = useState<PaymentMethod>('COD');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [postal, setPostal] = useState('');
  const [note, setNote] = useState('');
  const [coupon, setCoupon] = useState('');
  const [gift, setGift] = useState('');
  const [codes, setCodes] = useState({ coupon: '', giftCard: '' });
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => { const c = readCodes(); setCoupon(c.coupon); setGift(c.giftCard); setCodes(c); }, []);

  const { quote, error: quoteError, loading } = useQuote(
    { lines: cart.lines, couponCode: codes.coupon, giftCardCode: codes.giftCard, fulfilment, district, paymentMethod: payment },
    cart.ready,
  );

  useEffect(() => {
    if (quote && !started.current) { started.current = true; trackWithAttribution({ t: 'checkout_start' }); }
    // If the chosen method isn't offered (e.g. PayHere not set up), fall back to the first one that is.
    if (quote && !quote.methods.includes(payment)) setPayment(quote.methods[0]);
  }, [quote, payment]);

  if (!cart.ready) return <p className="text-muted">Loading…</p>;
  if (cart.lines.length === 0) {
    return <p className="text-muted">Your bag is empty. <Link href="/" className="underline">Keep shopping</Link></p>;
  }

  const p = quote?.price;
  const field = error?.field;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const t = currentTouch();
    const r = await placeOrderAction({
      lines: cart.lines,
      couponCode: codes.coupon,
      giftCardCode: codes.giftCard,
      fulfilment,
      paymentMethod: payment,
      name, phone, email,
      address: { line1, line2, city, district, postalCode: postal },
      note,
      attribution: { source: t.source, medium: t.medium, campaign: t.campaign, adId: t.adId, referrer: t.referrer, landingPath: t.landingPath },
    }).catch(() => ({ ok: false as const, error: 'Something went wrong. Nothing was charged. Please try again.' }));
    if (r.ok) {
      cart.clear();
      saveCodes({ coupon: '', giftCard: '' });
      router.push(`/order/${r.orderNumber}`);
    } else {
      setError({ text: r.error, field: 'field' in r ? r.field : undefined });
      setBusy(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-10 md:grid-cols-[minmax(0,1fr)_420px] md:gap-16" noValidate>
      <div className="space-y-10">
        {error && <p role="alert" className="rounded-[10px] border border-danger/30 bg-danger/10 p-4 text-sm text-danger">{error.text}</p>}

        <fieldset className="space-y-3">
          <legend className="mb-4 font-display text-[22px] font-medium tracking-[-0.03em] md:text-[26px]">Contact</legend>
          <label className="block text-[13px] font-medium">Full name
            <input className={`${input} mt-1.5 ${field === 'name' ? 'border-danger' : ''}`} value={name} onChange={e => setName(e.target.value)} autoComplete="name" required />
          </label>
          <label className="block text-[13px] font-medium">Mobile number
            <input className={`${input} mt-1.5 ${field === 'phone' ? 'border-danger' : ''}`} value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="077 123 4567" required />
          </label>
          <label className="block text-[13px] font-medium">Email <span className="text-muted">(optional, for your receipt)</span>
            <input className={`${input} mt-1.5 ${field === 'email' ? 'border-danger' : ''}`} value={email} onChange={e => setEmail(e.target.value)} type="email" autoComplete="email" />
          </label>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-4 font-display text-[22px] font-medium tracking-[-0.03em] md:text-[26px]">Delivery</legend>
          {pickupEnabled && (
            <div className="grid grid-cols-2 gap-2 text-sm">
              {(['DELIVERY', 'PICKUP'] as const).map(f => (
                <label key={f} className={`flex min-h-[56px] items-center gap-3 rounded-[10px] border bg-paper px-4 ${fulfilment === f ? 'border-ink' : 'border-line'}`}>
                  <input type="radio" name="fulfilment" checked={fulfilment === f} onChange={() => setFulfilment(f)} />
                  {f === 'DELIVERY' ? 'Deliver to me' : 'Pick up from the shop'}
                </label>
              ))}
            </div>
          )}
          {fulfilment === 'DELIVERY' ? (
            <div className={`space-y-3 ${field === 'address' ? 'rounded border border-danger p-2' : ''}`}>
              <label className="block text-[13px] font-medium">Address
                <input className={`${input} mt-1.5`} value={line1} onChange={e => setLine1(e.target.value)} autoComplete="address-line1" placeholder="House no., street" />
              </label>
              <input className={input} value={line2} onChange={e => setLine2(e.target.value)} autoComplete="address-line2" placeholder="Apartment, landmark (optional)" aria-label="Address line 2" />
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-[13px] font-medium">City
                  <input className={`${input} mt-1.5`} value={city} onChange={e => setCity(e.target.value)} autoComplete="address-level2" />
                </label>
                <label className="block text-[13px] font-medium">District
                  <select className={`${input} mt-1.5 bg-paper`} value={district} onChange={e => setDistrict(e.target.value)}>
                    {SL_DISTRICTS.map(d => <option key={d}>{d}</option>)}
                  </select>
                </label>
              </div>
              <label className="block text-[13px] font-medium">Postal code <span className="text-muted">(optional)</span>
                <input className={`${input} mt-1.5`} value={postal} onChange={e => setPostal(e.target.value)} autoComplete="postal-code" inputMode="numeric" />
              </label>
            </div>
          ) : (
            <p className="text-sm text-muted">We’ll message you when your order is ready to collect. Bring your order number.</p>
          )}
          <label className="block text-[13px] font-medium">Note for us <span className="text-muted">(optional)</span>
            <textarea className={`${input} mt-1.5`} rows={2} value={note} onChange={e => setNote(e.target.value)} maxLength={300} />
          </label>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-4 font-display text-[22px] font-medium tracking-[-0.03em] md:text-[26px]">Payment</legend>
          {(quote?.methods ?? ['COD', 'Online Transfer']).map(m => (
            <label key={m} className={`flex min-h-[56px] items-center gap-3 rounded-[10px] border bg-paper px-4 text-[15px] ${payment === m ? 'border-ink' : 'border-line'}`}>
              <input type="radio" name="payment" checked={payment === m} onChange={() => setPayment(m)} />
              <span>{m === 'COD' && fulfilment === 'PICKUP' ? 'Pay at the shop' : PAYMENT_LABELS[m]}</span>
              {m === 'COD' && <span className="ml-auto text-[13px] text-muted">{fulfilment === 'PICKUP' ? 'Pay when you collect' : 'Pay when it arrives'}</span>}
              {m === 'Online Transfer' && <span className="ml-auto text-[13px] text-muted">Details after you order</span>}
              {m === 'PayHere' && <span className="ml-auto text-[13px] text-muted">Visa · Mastercard</span>}
            </label>
          ))}
        </fieldset>

        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-4 font-display text-[22px] font-medium tracking-[-0.03em] sm:col-span-2 md:text-[26px]">Codes</legend>
          <label className="block text-[13px] font-medium">Discount code
            <input className={`${input} mt-1.5 uppercase`} value={coupon} onChange={e => setCoupon(e.target.value)} onBlur={() => { const c = { ...codes, coupon: coupon.trim().toUpperCase() }; setCodes(c); saveCodes(c); }} />
          </label>
          <label className="block text-[13px] font-medium">Gift card code
            <input className={`${input} mt-1.5 uppercase`} value={gift} onChange={e => setGift(e.target.value)} onBlur={() => { const c = { ...codes, giftCard: gift.trim().toUpperCase() }; setCodes(c); saveCodes(c); }} />
          </label>
          {quote?.couponMessage && <p className="text-sm text-danger sm:col-span-2">{quote.couponMessage}</p>}
          {quote?.giftCardMessage && <p className="text-sm text-danger sm:col-span-2">{quote.giftCardMessage}</p>}
        </fieldset>
      </div>

      <aside className="space-y-4 self-start rounded-[10px] bg-paper p-5 md:sticky md:top-28 md:p-7" aria-live="polite">
        <h2 className="text-[22px] md:text-[26px]">Your order</h2>
        {quoteError && <p className="text-sm text-danger">{quoteError}</p>}
        <ul className="space-y-2 text-sm">
          {quote?.lines.filter(l => l.quantity > 0).map(l => (
            <li key={l.productId} className="flex justify-between gap-3">
              <span className="min-w-0">{l.title}<span className="block text-xs text-muted">{[l.color, l.size].filter(Boolean).join(' · ')} × {l.quantity}</span></span>
              <span className="shrink-0">{formatLKR(l.unitPrice * l.quantity)}</span>
            </li>
          ))}
        </ul>
        {quote?.lines.some(l => l.issue) && (
          <p className="text-sm text-gold">Some items changed. <Link href="/bag" className="underline">Review your bag</Link></p>
        )}
        {p && (
          <dl className="space-y-1 border-t border-line pt-3 text-sm">
            <Line label="Items" value={formatLKR(p.itemsSubtotal)} />
            {p.offerDiscount > 0 && <Line label="Offers" value={`− ${formatLKR(p.offerDiscount)}`} />}
            {p.couponDiscount > 0 && <Line label={`Code ${quote?.couponCode}`} value={`− ${formatLKR(p.couponDiscount)}`} />}
            <Line label="Delivery" value={p.shippingFee === 0 ? (fulfilment === 'PICKUP' ? 'Free pick-up' : 'Free') : formatLKR(p.shippingFee)} />
            {p.additions.map(a => <Line key={a.id} label={a.name} value={formatLKR(a.amount)} />)}
            {p.giftCardAmount > 0 && <Line label="Gift card" value={`− ${formatLKR(p.giftCardAmount)}`} />}
            <div className="flex justify-between border-t border-line pt-3 text-lg font-medium"><dt>Total</dt><dd>{formatLKR(p.total)}</dd></div>
          </dl>
        )}
        {quote?.freeShippingFrom && fulfilment === 'DELIVERY' && p && p.shippingFee > 0 && (
          <p className="text-xs text-muted">Free delivery on orders over {formatLKR(quote.freeShippingFrom)}.</p>
        )}
        <button
          disabled={busy || loading || !quote?.ok}
          className="btn w-full disabled:opacity-40"
        >{busy ? 'Placing your order…' : payment === 'PayHere' ? 'Continue to payment' : 'Place order'}</button>
        <p className="text-xs text-muted">By placing an order you agree to our <Link href="/pages/terms" className="underline">terms</Link>.</p>
      </aside>
    </form>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3"><dt>{label}</dt><dd className="shrink-0">{value}</dd></div>;
}
