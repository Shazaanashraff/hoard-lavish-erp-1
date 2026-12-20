import 'server-only';
import { createHash } from 'node:crypto';

/**
 * PayHere (cards). Only offered when PAYHERE_MERCHANT_ID and PAYHERE_SECRET are set.
 * Flow: the order is placed as PENDING_PAYMENT (stock held 30 min); the confirmation page posts a form to
 * PayHere; PayHere calls /api/payhere/notify; we check the md5sig and mark the order paid.
 */
const md5 = (s: string) => createHash('md5').update(s).digest('hex').toUpperCase();

export function isPayhereConfigured(): boolean {
  return Boolean(process.env.PAYHERE_MERCHANT_ID && process.env.PAYHERE_SECRET);
}

export const payhereCheckoutUrl = (): string =>
  process.env.PAYHERE_SANDBOX === '1' ? 'https://sandbox.payhere.lk/pay/checkout' : 'https://www.payhere.lk/pay/checkout';

const amountString = (n: number) => n.toFixed(2);

/** Hash PayHere expects on the outgoing form: md5(merchant_id + order_id + amount + currency + md5(secret)). */
export function payhereOutgoingHash(orderNumber: string, amount: number): string {
  return md5(`${process.env.PAYHERE_MERCHANT_ID}${orderNumber}${amountString(amount)}LKR${md5(process.env.PAYHERE_SECRET ?? '')}`);
}

/** Signature of PayHere's notification: md5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + md5(secret)). */
export function payhereNotifyValid(f: Record<string, string>): boolean {
  if (!isPayhereConfigured()) return false;
  const expected = md5(
    `${f.merchant_id ?? ''}${f.order_id ?? ''}${f.payhere_amount ?? ''}${f.payhere_currency ?? ''}${f.status_code ?? ''}${md5(process.env.PAYHERE_SECRET ?? '')}`,
  );
  return f.merchant_id === process.env.PAYHERE_MERCHANT_ID && expected === (f.md5sig ?? '').toUpperCase();
}

export function payhereFields(order: { orderNumber: string; total: number; name: string; phone: string; email: string; city: string; address: string }, siteUrl: string) {
  const [first, ...rest] = order.name.trim().split(/\s+/);
  return {
    merchant_id: process.env.PAYHERE_MERCHANT_ID ?? '',
    return_url: `${siteUrl}/order/${order.orderNumber}`,
    cancel_url: `${siteUrl}/order/${order.orderNumber}`,
    notify_url: `${siteUrl}/api/payhere/notify`,
    order_id: order.orderNumber,
    items: `Hoard Lavish order ${order.orderNumber}`,
    currency: 'LKR',
    amount: amountString(order.total),
    first_name: first || 'Customer',
    last_name: rest.join(' ') || '-',
    email: order.email || 'noreply@hoardlavish.com',
    phone: order.phone,
    address: order.address || '-',
    city: order.city || '-',
    country: 'Sri Lanka',
    hash: payhereOutgoingHash(order.orderNumber, order.total),
  };
}
