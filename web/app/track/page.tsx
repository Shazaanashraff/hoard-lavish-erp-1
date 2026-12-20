import type { Metadata } from 'next';
import { OrderLookupForm } from '@/components/order-lookup-form';

export const metadata: Metadata = { title: 'Track your order' };

export default function TrackPage() {
  return (
    <section className="mx-auto max-w-xl px-4 py-10">
      <h1 className="mb-2 text-2xl font-semibold">Track your order</h1>
      <p className="mb-6 text-sm text-neutral-600">Enter your order number and the phone number you used. You’ll find the number in your order confirmation.</p>
      <OrderLookupForm goTo />
    </section>
  );
}
