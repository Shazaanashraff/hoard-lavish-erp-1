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
    <section className="mx-auto max-w-5xl page-pad py-10 md:py-14">
      <h1 className="mb-8 md:mb-10 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Checkout</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <CheckoutLoader />
      </Suspense>
    </section>
  );
}
