import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { OrderLookupForm } from '@/components/order-lookup-form';
import { PAYMENT_LABELS, statusLabel, type PaymentMethod } from '@/lib/checkout-core';
import { formatLKR } from '@/lib/money';
import { loadOrderView } from '@/lib/orders';
import { isPayhereConfigured, payhereCheckoutUrl, payhereFields } from '@/lib/payhere';
import { getSessionCustomer, readGrantedOrders } from '@/lib/session';
import { db } from '@/lib/supabase-server';
import { PayhereForm } from './payhere-form';

export const metadata: Metadata = { title: 'Your order', robots: { index: false, follow: false } };

async function OrderDetail({ number }: { number: string }) {
  const n = number.toUpperCase();
  let allowed = (await readGrantedOrders()).includes(n);
  if (!allowed) {
    const me = await getSessionCustomer();
    if (me) {
      const { data } = await db().from('web_orders').select('id').eq('order_number', n).eq('customer_id', me.id).maybeSingle();
      allowed = !!data;
    }
  }
  if (!allowed) {
    return (
      <div className="max-w-xl">
        <h1 className="mb-2 text-2xl font-semibold">Order {n}</h1>
        <p className="mb-6 text-sm text-neutral-600">To keep your details private, please confirm the phone number on this order.</p>
        <OrderLookupForm initialNumber={n} />
      </div>
    );
  }

  const o = await loadOrderView(n);
  if (!o) {
    return <p className="text-neutral-600">We couldn’t find that order. <Link href="/track" className="underline">Try again</Link></p>;
  }

  const { data: settings } = await db().from('web_settings').select('bank_instructions, support_phone, whatsapp_number').eq('id', 1).maybeSingle();
  const cancelled = ['CANCELLED', 'FAILED_DELIVERY', 'RETURNED', 'REFUNDED'].includes(o.status);
  const steps = o.fulfilment === 'PICKUP'
    ? ['PLACED', 'CONFIRMED', 'PACKING', 'READY', 'COLLECTED']
    : ['PLACED', 'CONFIRMED', 'PACKING', 'READY', 'DISPATCHED', 'DELIVERED'];
  const reached = new Set(o.timeline.map(t => t.status));
  const currentIdx = Math.max(-1, ...steps.map((s, i) => (reached.has(s) || o.status === s ? i : -1)));
  const needsCardPayment = o.status === 'PENDING_PAYMENT' && o.paymentMethod === 'PayHere' && isPayhereConfigured();
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hoardlavish.com';
  const payFields = needsCardPayment
    ? payhereFields({ orderNumber: o.orderNumber, total: o.total, name: o.customerName, phone: '', email: '', city: o.address.city ?? '', address: o.address.line1 ?? '' }, site)
    : null;

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-neutral-500">Order {o.orderNumber} · {new Date(o.placedAt).toLocaleDateString('en-LK', { dateStyle: 'medium' })}</p>
        <h1 className="mt-1 text-2xl font-semibold">{cancelled ? statusLabel(o.status, o.fulfilment) : o.status === 'PLACED' ? 'Thank you, your order is in' : statusLabel(o.status, o.fulfilment)}</h1>
        {o.status === 'PLACED' && <p className="mt-1 text-sm text-neutral-600">We’ll confirm it shortly{o.paymentMethod === 'COD' ? ' and you’ll pay when it arrives' : ''}.</p>}
      </div>

      {needsCardPayment && payFields && (
        <div className="border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="mb-3">Your items are held for you until {o.reservedUntil ? new Date(o.reservedUntil).toLocaleTimeString('en-LK', { timeStyle: 'short' }) : 'a short while'}. Complete your payment to confirm the order.</p>
          <PayhereForm action={payhereCheckoutUrl()} fields={payFields} />
        </div>
      )}
      {o.status === 'PENDING_PAYMENT' && o.paymentMethod !== 'PayHere' && (
        <p className="border border-amber-300 bg-amber-50 p-4 text-sm">We’re waiting for your payment.</p>
      )}
      {o.paymentMethod === 'Online Transfer' && o.paymentStatus !== 'PAID' && !cancelled && (
        <div className="border border-neutral-300 p-4 text-sm">
          <p className="font-medium">Bank transfer details</p>
          <p className="mt-2 whitespace-pre-line">{settings?.bank_instructions?.trim() || 'We’ll message you the bank details shortly.'}</p>
          <p className="mt-2 text-neutral-600">Use <strong>{o.orderNumber}</strong> as the payment reference. We pack your order once the payment arrives.</p>
        </div>
      )}

      {!cancelled && (
        <ol className="grid grid-cols-3 gap-y-4 text-xs sm:grid-cols-6" aria-label="Order progress">
          {steps.map((s, i) => (
            <li key={s} className={i <= currentIdx ? 'font-medium text-neutral-900' : 'text-neutral-400'}>
              <span className={`mb-1 block h-1 ${i <= currentIdx ? 'bg-neutral-900' : 'bg-neutral-200'}`} />{statusLabel(s, o.fulfilment)}
            </li>
          ))}
        </ol>
      )}
      {(o.courier || o.trackingNumber) && (
        <p className="text-sm">Courier: <strong>{o.courier || '—'}</strong>{o.trackingNumber && <> · Tracking number: <strong>{o.trackingNumber}</strong></>}</p>
      )}

      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="mb-2 font-medium">Items</h2>
          <ul className="divide-y divide-neutral-200 border-y border-neutral-200 text-sm">
            {o.items.map((i, k) => (
              <li key={k} className="flex justify-between gap-3 py-2">
                <span>{i.name}<span className="block text-xs text-neutral-500">{[i.color, i.size].filter(Boolean).join(' · ')} × {i.quantity}</span></span>
                <span>{formatLKR(i.unitPrice * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 text-sm">
            <Row l="Items" v={formatLKR(o.itemsSubtotal)} />
            {o.offerDiscount > 0 && <Row l="Offers" v={`− ${formatLKR(o.offerDiscount)}`} />}
            {o.couponDiscount > 0 && <Row l="Discount code" v={`− ${formatLKR(o.couponDiscount)}`} />}
            {o.fulfilment === 'DELIVERY' && <Row l="Delivery" v={o.shippingFee ? formatLKR(o.shippingFee) : 'Free'} />}
            {o.additionsTotal > 0 && <Row l="Fees" v={formatLKR(o.additionsTotal)} />}
            {o.giftCardAmount > 0 && <Row l="Gift card" v={`− ${formatLKR(o.giftCardAmount)}`} />}
            <div className="flex justify-between border-t border-neutral-200 pt-2 text-base font-semibold"><dt>Total</dt><dd>{formatLKR(o.total)}</dd></div>
          </dl>
        </div>
        <div className="space-y-5 text-sm">
          <div>
            <h2 className="mb-1 font-medium">{o.fulfilment === 'PICKUP' ? 'Pick-up' : 'Delivering to'}</h2>
            {o.fulfilment === 'PICKUP' ? <p>Collect from the shop. Bring your order number.</p> : (
              <p>{o.customerName}<br />{[o.address.line1, o.address.line2, o.address.city, o.address.district, o.address.postalCode].filter(Boolean).join(', ')}</p>
            )}
          </div>
          <div>
            <h2 className="mb-1 font-medium">Payment</h2>
            <p>{PAYMENT_LABELS[o.paymentMethod as PaymentMethod] ?? o.paymentMethod} · {o.paymentStatus === 'PAID' ? 'Paid' : o.paymentStatus === 'COD_COLLECTED' ? 'Paid on delivery' : o.paymentStatus === 'COD_PENDING' ? 'Pay on delivery' : 'Not paid yet'}</p>
          </div>
          <p className="text-neutral-600">Questions? {settings?.support_phone ? <>Call {settings.support_phone}. </> : null}{settings?.whatsapp_number ? <a className="underline" href={`https://wa.me/${settings.whatsapp_number.replace(/\D/g, '')}`}>WhatsApp us</a> : null}</p>
        </div>
      </div>
    </div>
  );
}

const Row = ({ l, v }: { l: string; v: string }) => <div className="flex justify-between gap-3"><dt>{l}</dt><dd>{v}</dd></div>;

async function Resolved({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  return <OrderDetail number={number} />;
}

export default function OrderPage({ params }: PageProps<'/order/[number]'>) {
  return (
    <section className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<p className="text-neutral-500">Loading your order…</p>}>
        <Resolved params={params} />
      </Suspense>
    </section>
  );
}
