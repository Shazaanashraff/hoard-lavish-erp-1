import { NextResponse, type NextRequest } from 'next/server';
import { db, isDbConfigured } from '@/lib/supabase-server';
import { payhereNotifyValid } from '@/lib/payhere';
import { sendReceipt } from '@/lib/receipt-email';

/**
 * PayHere calls this after a card payment. We trust nothing in it until the md5 signature checks out,
 * then confirm the amount against the order before marking it paid (fn_web_mark_paid is idempotent).
 */
export async function POST(req: NextRequest) {
  if (!isDbConfigured()) return new NextResponse(null, { status: 503 });
  const form = await req.formData();
  const f: Record<string, string> = {};
  form.forEach((v, k) => { if (typeof v === 'string') f[k] = v; });
  if (!payhereNotifyValid(f)) return new NextResponse(null, { status: 400 });

  const { data: order } = await db().from('web_orders').select('id, total_amount, payment_status').eq('order_number', f.order_id).maybeSingle();
  if (!order) return new NextResponse(null, { status: 404 });

  if (f.status_code === '2') {
    if (Math.abs(Number(f.payhere_amount) - Number(order.total_amount)) > 0.01 || f.payhere_currency !== 'LKR') {
      return new NextResponse(null, { status: 409 });
    }
    const { error } = await db().rpc('fn_web_mark_paid', { p_order_id: order.id, p_ref: f.payment_id ?? '', p_actor: 'PayHere' });
    if (error) return new NextResponse(null, { status: 500 }); // PayHere retries
    if (order.payment_status !== 'PAID') await sendReceipt(f.order_id!);
  } else if (f.status_code === '-2' || f.status_code === '-1' || f.status_code === '-3') {
    await db().from('web_orders').update({ payment_status: 'FAILED' }).eq('id', order.id).eq('payment_status', 'PENDING');
  }
  return new NextResponse(null, { status: 200 });
}
