import type { Metadata } from 'next';
import { BalanceChecker } from './balance-checker';

export const metadata: Metadata = { title: 'Gift cards', description: 'Give a Hoard Lavish gift card, redeemable in store and online.' };

export default function GiftCardsPage() {
  return (
    <section className="mx-auto max-w-2xl page-pad py-10">
      <h1 className="mb-3 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Gift cards</h1>
      <p className="text-muted">A Hoard Lavish gift card works in the shop and on this website. Ask for one at any branch, or message us on WhatsApp and we’ll send it to you.</p>
      <h2 className="mb-2 mt-10 font-medium">Check your balance</h2>
      <BalanceChecker />
      <h2 className="mb-2 mt-10 font-medium">Using a gift card online</h2>
      <p className="text-sm text-muted">Enter the code in the “Gift card code” box at checkout. If it doesn’t cover the whole order, you pay the rest the usual way.</p>
    </section>
  );
}
