import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getSettings } from '@/lib/catalog';
import { CheckoutForm } from './checkout-form';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

async function CheckoutLoader() {
  const s = await getSettings();
  return <CheckoutForm pickupEnabled={s.pickupEnabled} />;
}

export default function CheckoutPage() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Checkout</h1>
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <CheckoutLoader />
      </Suspense>
    </section>
  );
}
