import type { Metadata } from 'next';
import { OrderLookupForm } from '@/components/order-lookup-form';

export const metadata: Metadata = { title: 'Track your order' };

export default function TrackPage() {
  return (
    <section className="mx-auto max-w-xl page-pad py-10">
      <h1 className="mb-2 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Track your order</h1>
      <p className="mb-6 text-sm text-muted">Enter your order number and the phone number you used. You’ll find the number in your order confirmation.</p>
      <OrderLookupForm goTo />
    </section>
  );
}
