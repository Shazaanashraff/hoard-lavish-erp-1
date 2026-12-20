import type { Metadata } from 'next';
import { BagView } from './bag-view';

export const metadata: Metadata = { title: 'Your bag', robots: { index: false } };

export default function BagPage() {
  return (
    <section className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Your bag</h1>
      <BagView />
    </section>
  );
}
