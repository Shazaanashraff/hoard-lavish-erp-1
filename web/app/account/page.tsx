import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { statusLabel } from '@/lib/checkout-core';
import { formatLKR } from '@/lib/money';
import { getSessionCustomer } from '@/lib/session';
import { db, isDbConfigured } from '@/lib/supabase-server';
import { SignInForm } from './sign-in-form';
import { isDemo } from '@/lib/demo-catalog';
import { SignOutButton } from './sign-out-button';

export const metadata: Metadata = { title: 'Your account', robots: { index: false } };

async function Account() {
  if (!isDbConfigured() && !isDemo()) return <p className="text-muted">The shop isn’t connected yet.</p>;
  const me = isDemo() ? null : await getSessionCustomer();
  if (!me) {
    return (
      <div>
        <h1 className="mb-2 text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Sign in</h1>
        <p className="mb-6 text-sm text-muted">No password needed. We’ll text you a code. You’ll see your orders and loyalty points, and checkout is faster.</p>
        <SignInForm />
      </div>
    );
  }
  const { data: orders } = await db()
    .from('web_orders')
    .select('order_number, status, fulfilment, total_amount, placed_at')
    .eq('customer_id', me.id)
    .order('placed_at', { ascending: false })
    .limit(20);
  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[34px] leading-[1.02] tracking-[-0.045em] md:text-[56px]">Hi{me.name ? `, ${me.name.split(' ')[0]}` : ''}</h1>
          <p className="text-sm text-muted">{me.phone}</p>
        </div>
        <SignOutButton />
      </div>
      <div className="inline-block border border-line p-4">
        <p className="text-xs uppercase tracking-wide text-muted">Loyalty points</p>
        <p className="text-2xl font-medium">{me.loyaltyPoints.toLocaleString('en-US')}</p>
      </div>
      <div>
        <h2 className="mb-2 font-medium">Your orders</h2>
        {!orders?.length ? <p className="text-sm text-muted">No website orders yet. <Link href="/" className="underline">Start shopping</Link></p> : (
          <ul className="divide-y divide-line border-y border-line text-sm">
            {orders.map(o => (
              <li key={o.order_number}>
                <Link href={`/order/${o.order_number}`} className="flex items-center justify-between gap-3 py-3 hover:bg-paper">
                  <span><strong>{o.order_number}</strong><span className="block text-xs text-muted">{new Date(o.placed_at).toLocaleDateString('en-LK', { dateStyle: 'medium' })}</span></span>
                  <span className="text-right">{formatLKR(Number(o.total_amount))}<span className="block text-xs text-muted">{statusLabel(o.status, o.fulfilment)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <section className="mx-auto max-w-3xl page-pad py-10">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Account />
      </Suspense>
    </section>
  );
}
