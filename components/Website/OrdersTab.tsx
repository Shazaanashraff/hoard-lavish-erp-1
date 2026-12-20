import React, { useMemo, useState } from 'react';
import { X, Package } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { fmtCurrency } from '../../utils/formatters';
import { extractDbErrorMessage } from '../../utils/errors';
import * as db from '../../services/supabaseService';
import type { WebOrderDetail, WebOrderSummary } from '../../types';
import { availableActions, OPEN_STATUSES, type OrderAction } from './orderActions';

export const STATUS_STYLE: Record<string, string> = {
  PENDING_PAYMENT: 'bg-slate-100 text-slate-600',
  PLACED: 'bg-amber-100 text-amber-800',
  CONFIRMED: 'bg-blue-100 text-blue-800',
  PACKING: 'bg-blue-100 text-blue-800',
  READY: 'bg-indigo-100 text-indigo-800',
  DISPATCHED: 'bg-violet-100 text-violet-800',
  DELIVERED: 'bg-green-100 text-green-800',
  COLLECTED: 'bg-green-100 text-green-800',
  CANCELLED: 'bg-red-100 text-red-700',
  FAILED_DELIVERY: 'bg-red-100 text-red-700',
  RETURNED: 'bg-orange-100 text-orange-800',
  REFUNDED: 'bg-orange-100 text-orange-800',
};

const label = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase());

interface Props {
  orders: WebOrderSummary[];
  loading: boolean;
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
}

const OrdersTab: React.FC<Props> = ({ orders, loading, onChanged, onError }) => {
  const { currentUser } = useStore();
  const [showAll, setShowAll] = useState(false);
  const [detail, setDetail] = useState<WebOrderDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [courier, setCourier] = useState('');
  const [tracking, setTracking] = useState('');
  const [payRef, setPayRef] = useState('');

  const rows = useMemo(
    () => (showAll ? orders : orders.filter(o => OPEN_STATUSES.includes(o.status))),
    [orders, showAll],
  );

  const open = async (id: string) => {
    try {
      setCourier(''); setTracking(''); setPayRef('');
      setDetail(await db.fetchWebOrderDetail(id));
    } catch (err) {
      onError(extractDbErrorMessage(err, 'Could not open the order.'));
    }
  };

  const run = async (action: OrderAction) => {
    if (!detail) return;
    if (action.confirm && !window.confirm(action.confirm)) return;
    if (action.needsCourier && !courier.trim()) { onError('Enter the courier before dispatching.'); return; }
    setBusy(true);
    try {
      const actor = currentUser?.name ?? 'staff';
      if (action.kind === 'paid') await db.markWebOrderPaid(detail.id, payRef.trim(), actor);
      else await db.setWebOrderStatus(detail.id, action.to!, actor, '', courier.trim() || undefined, tracking.trim() || undefined);
      await onChanged();
      setDetail(await db.fetchWebOrderDetail(detail.id));
      void db.refreshStoreCache(['catalog']); // stock changed: let the store show the new availability
    } catch (err) {
      onError(db.webOrderErrorMessage(err) ?? extractDbErrorMessage(err, 'Could not update the order.'));
    } finally {
      setBusy(false);
    }
  };

  const actions = detail ? availableActions(detail) : [];
  const addr = detail?.shippingAddress ?? {};

  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
        <span>{rows.length} {showAll ? 'orders' : 'open orders'}</span>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show finished and cancelled
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="p-6 text-center text-sm text-slate-500">{loading ? 'Loading…' : showAll ? 'No website orders yet.' : 'No open website orders.'}</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-slate-400">
            <tr>
              <th className="py-2">Order</th><th>Customer</th><th className="hidden md:table-cell">Source</th>
              <th>Payment</th><th className="text-right">Total</th><th className="text-right">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(o => (
              <tr key={o.id} onClick={() => void open(o.id)} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50">
                <td className="py-2">
                  <p className="font-semibold text-slate-800">{o.orderNumber}</p>
                  <p className="text-xs text-slate-400">{new Date(o.placedAt).toLocaleString()} · {o.fulfilment === 'PICKUP' ? 'Pick-up' : 'Delivery'}</p>
                </td>
                <td><p>{o.customerName || '—'}</p><p className="text-xs text-slate-400">{o.phone}</p></td>
                <td className="hidden md:table-cell text-xs text-slate-500">{o.source || 'direct'}{o.campaign ? ` · ${o.campaign}` : ''}</td>
                <td className="text-xs">{o.paymentMethod}<br /><span className="text-slate-400">{label(o.paymentStatus)}</span></td>
                <td className="text-right font-medium">{fmtCurrency(o.totalAmount)}</td>
                <td className="text-right">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[o.status] ?? 'bg-slate-100'}`}>{label(o.status)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {detail && (
        <div className="fixed inset-0 z-[150] flex justify-end bg-slate-900/40" onClick={() => setDetail(null)}>
          <aside className="flex h-full w-full max-w-md flex-col bg-white shadow-xl" onClick={e => e.stopPropagation()}>
            <header className="flex items-start justify-between border-b border-slate-100 p-4">
              <div>
                <p className="text-lg font-bold text-slate-900">{detail.orderNumber}</p>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[detail.status] ?? 'bg-slate-100'}`}>{label(detail.status)}</span>
              </div>
              <button onClick={() => setDetail(null)} aria-label="Close" className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </header>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
              <section>
                <p className="font-medium text-slate-800">{detail.customerName || '—'}</p>
                <p className="text-slate-500">{detail.phone}{detail.email ? ` · ${detail.email}` : ''}</p>
                {detail.fulfilment === 'DELIVERY' ? (
                  <p className="mt-1 text-slate-600">
                    {[addr.line1, addr.line2, addr.city, addr.district, addr.postalCode ?? addr.postal_code].filter(Boolean).join(', ') || 'No address'}
                    {addr.landmark ? ` (near ${addr.landmark})` : ''}
                  </p>
                ) : <p className="mt-1 text-slate-600">Customer collects from the shop.</p>}
                {detail.customerNote && <p className="mt-2 rounded bg-amber-50 p-2 text-amber-900">“{detail.customerNote}”</p>}
              </section>

              <section>
                <p className="mb-1 flex items-center gap-1 text-xs font-semibold uppercase text-slate-400"><Package size={12} /> Items</p>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                  {detail.items.map((i, n) => (
                    <li key={n} className="flex justify-between gap-2 p-2">
                      <span>{i.quantity} × {i.productName}{[i.color, i.size].filter(Boolean).length ? <span className="text-slate-400"> · {[i.color, i.size].filter(Boolean).join(' / ')}</span> : null}</span>
                      <span className="text-slate-600">{fmtCurrency(i.quantity * i.unitPrice)}</span>
                    </li>
                  ))}
                </ul>
                <dl className="mt-2 space-y-0.5 text-xs text-slate-500">
                  <div className="flex justify-between"><dt>Items</dt><dd>{fmtCurrency(detail.itemsSubtotal)}</dd></div>
                  {detail.offerDiscount > 0 && <div className="flex justify-between"><dt>Offers</dt><dd>− {fmtCurrency(detail.offerDiscount)}</dd></div>}
                  {detail.couponDiscount > 0 && <div className="flex justify-between"><dt>Coupon {detail.couponCode}</dt><dd>− {fmtCurrency(detail.couponDiscount)}</dd></div>}
                  {detail.shippingFee > 0 && <div className="flex justify-between"><dt>Delivery</dt><dd>{fmtCurrency(detail.shippingFee)}</dd></div>}
                  {detail.additionsTotal > 0 && <div className="flex justify-between"><dt>Fees</dt><dd>{fmtCurrency(detail.additionsTotal)}</dd></div>}
                  {detail.giftCardAmount > 0 && <div className="flex justify-between"><dt>Gift card</dt><dd>− {fmtCurrency(detail.giftCardAmount)}</dd></div>}
                  <div className="flex justify-between border-t border-slate-100 pt-1 text-sm font-semibold text-slate-800"><dt>Total to pay</dt><dd>{fmtCurrency(detail.totalAmount)}</dd></div>
                </dl>
                <p className="mt-1 text-xs text-slate-500">{detail.paymentMethod} · {label(detail.paymentStatus)}</p>
                {detail.reservedUntil && detail.status === 'PENDING_PAYMENT' && (
                  <p className="mt-1 text-xs text-amber-700">Stock held until {new Date(detail.reservedUntil).toLocaleTimeString()}, then released.</p>
                )}
                {detail.courier && <p className="mt-1 text-xs text-slate-500">Courier: {detail.courier}{detail.trackingNumber ? ` · ${detail.trackingNumber}` : ''}</p>}
              </section>

              {actions.some(a => a.kind === 'paid') && (
                <input value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="Payment reference (optional, e.g. bank slip no.)"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              )}
              {actions.some(a => a.needsCourier) && (
                <div className="grid grid-cols-2 gap-2">
                  <input value={courier} onChange={e => setCourier(e.target.value)} placeholder="Courier" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <input value={tracking} onChange={e => setTracking(e.target.value)} placeholder="Tracking no." className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </div>
              )}

              <section>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-400">History</p>
                <ol className="space-y-1 text-xs text-slate-500">
                  {detail.events.map(e => (
                    <li key={e.id}>
                      <span className="text-slate-400">{new Date(e.createdAt).toLocaleString()}</span> · {e.note || (e.toStatus ? label(e.toStatus) : e.type)}
                      {e.actor ? <span className="text-slate-400"> — {e.actor}</span> : null}
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            {actions.length > 0 && (
              <footer className="flex flex-wrap gap-2 border-t border-slate-100 p-4">
                {actions.map(a => (
                  <button key={a.id} disabled={busy} onClick={() => void run(a)}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 ${
                      a.tone === 'primary' ? 'bg-slate-900 text-white hover:bg-slate-800'
                      : a.tone === 'danger' ? 'border border-red-200 text-red-700 hover:bg-red-50'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                    {a.label}
                  </button>
                ))}
              </footer>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};

export default OrdersTab;
