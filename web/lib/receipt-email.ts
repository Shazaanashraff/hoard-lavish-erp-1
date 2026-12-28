import { db, isDbConfigured } from './supabase-server';
import { loadOrderView } from './orders';
import { getSettings } from './catalog';

/**
 * Order receipt by email, sent through Resend (https://resend.com) when RESEND_API_KEY and RESEND_FROM are set.
 * Sent once per order: for cash on delivery and bank transfer when the order is placed, for PayHere when the payment
 * notification marks it paid. Resend's Idempotency-Key makes a retry (PayHere resends notifications) a no-op.
 * Never throws: a receipt that fails to send must not fail the order.
 */
const money = (n: number) => `Rs ${Math.round(n).toLocaleString('en-LK')}`;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function receiptConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.RESEND_FROM;
}

export async function sendReceipt(orderNumber: string): Promise<void> {
  try {
    if (!receiptConfigured() || !isDbConfigured()) return;
    const { data: row } = await db().from('web_orders').select('email').eq('order_number', orderNumber).maybeSingle();
    const to = String(row?.email ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return;
    const [o, s] = await Promise.all([loadOrderView(orderNumber), getSettings()]);
    if (!o) return;
    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hoardlavish.com').replace(/\/$/, '');

    const rows = o.items.map(i =>
      `<tr><td style="padding:8px 0;border-bottom:1px solid #E4DED3">${esc(i.name)}<br><span style="color:#7A746B;font-size:13px">${esc(i.color)} · ${esc(i.size)} · ${i.quantity} ×</span></td>` +
      `<td style="padding:8px 0;border-bottom:1px solid #E4DED3;text-align:right;white-space:nowrap">${money(i.unitPrice * i.quantity)}</td></tr>`).join('');
    const line = (label: string, n: number, minus = false) => n
      ? `<tr><td style="padding:4px 0;color:#7A746B">${label}</td><td style="padding:4px 0;text-align:right">${minus ? '− ' : ''}${money(n)}</td></tr>` : '';
    const paid = o.paymentStatus === 'PAID';
    const how = o.fulfilment === 'PICKUP' ? 'We will text you when your order is ready to collect.' : 'We will text you the tracking number when it is sent.';

    const html = `<!doctype html><html><body style="margin:0;background:#F4F0E9;font-family:Inter,Arial,sans-serif;color:#151412">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="letter-spacing:.28em;font-weight:600;font-size:13px;margin:0 0 28px">HOARD&nbsp;LAVISH</p>
<h1 style="font-size:26px;font-weight:500;margin:0 0 8px">Thank you, ${esc(o.customerName.split(' ')[0] || 'there')}.</h1>
<p style="margin:0 0 24px;color:#4A463F">Order ${esc(o.orderNumber)} · ${paid ? 'Paid' : esc(o.paymentMethod === 'COD' ? (o.fulfilment === 'PICKUP' ? 'Pay at the shop' : 'Cash on delivery') : o.paymentMethod)}. ${how}</p>
<table style="width:100%;border-collapse:collapse;font-size:15px">${rows}</table>
<table style="width:100%;border-collapse:collapse;font-size:15px;margin-top:12px">
${line('Items', o.itemsSubtotal)}${line('Offers', o.offerDiscount, true)}${line('Coupon', o.couponDiscount, true)}
${line('Delivery', o.shippingFee)}${line('Extras', o.additionsTotal)}${line('Gift card', o.giftCardAmount, true)}
<tr><td style="padding:10px 0;font-weight:600;border-top:1px solid #151412">Total</td><td style="padding:10px 0;text-align:right;font-weight:600;border-top:1px solid #151412">${money(o.total)}</td></tr>
</table>
<p style="margin:28px 0"><a href="${site}/order/${encodeURIComponent(o.orderNumber)}" style="background:#151412;color:#F4F0E9;text-decoration:none;padding:12px 22px;border-radius:999px;display:inline-block">Track your order</a></p>
<p style="color:#7A746B;font-size:13px;margin:0">Questions? ${s.supportPhone ? `Call or WhatsApp ${esc(s.supportPhone)}` : 'Reply to this email'}.</p>
</div></body></html>`;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `receipt-${o.orderNumber}`,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM,
        to: [to],
        reply_to: s.supportEmail || undefined,
        subject: `Your Hoard Lavish order ${o.orderNumber}`,
        html,
      }),
    });
    if (!res.ok) console.error('receipt email failed', res.status, (await res.text()).slice(0, 200));
  } catch (e) {
    console.error('receipt email error', e);
  }
}
