import type { Metadata } from 'next';
import { BagView } from './bag-view';

export const metadata: Metadata = { title: 'Your bag', robots: { index: false } };

export default function BagPage() {
  return (
    <section className="mx-auto max-w-4xl page-pad py-10 md:py-14">
      <h1 className="mb-8 md:mb-10 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Your bag</h1>
      <BagView />
    </section>
  );
}
