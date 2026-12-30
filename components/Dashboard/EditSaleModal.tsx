import React, { useMemo, useState } from 'react';
import { Edit2, Minus, Plus, Trash2, X, Lock } from 'lucide-react';
import type { CartItem, SalesRecord } from '../../types';
import { fmtCurrency } from '../../utils/formatters';
import {
  PAYMENT_METHODS, billOnlyDiscount, editTotals, linesLocked, validateSaleEdit,
  type PaymentMethod, type SaleEdit,
} from '../../utils/saleEdit';

interface Props {
  sale: SalesRecord;
  onClose: () => void;
  /** Saves the edit; throw to show the error in the window. */
  onSave: (edit: SaleEdit) => Promise<void>;
}

const num = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
};

/**
 * Edit a saved bill: quantities, per-item discount, bill discount, payment method
 * (with the Cash+Card split). A bill that used an offer keeps its items as sold.
 */
const EditSaleModal: React.FC<Props> = ({ sale, onClose, onSave }) => {
  const locked = linesLocked(sale);
  const [items, setItems] = useState<CartItem[]>(() => sale.items.map(i => ({ ...i, discount: i.discount || 0 })));
  const [billDiscount, setBillDiscount] = useState<number>(() => billOnlyDiscount(sale));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(sale.paymentMethod);
  const [cashAmount, setCashAmount] = useState<number>(sale.paymentMethod === 'Cash+Card' ? sale.cashAmount ?? 0 : 0);
  const [cardAmount, setCardAmount] = useState<number>(sale.paymentMethod === 'Cash+Card' ? sale.cardAmount ?? 0 : 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const edit: SaleEdit = { items, billDiscount, paymentMethod, cashAmount, cardAmount, customerId: sale.customerId };
  const totals = useMemo(() => editTotals(sale, edit), [sale, items, billDiscount]); // eslint-disable-line react-hooks/exhaustive-deps
  const problem = validateSaleEdit(sale, edit);
  const changed = totals.total !== sale.totalAmount || paymentMethod !== sale.paymentMethod
    || totals.discount !== sale.discount || JSON.stringify(items.map(i => [i.id, i.quantity, i.discount])) !== JSON.stringify(sale.items.map(i => [i.id, i.quantity, i.discount || 0]))
    || (paymentMethod === 'Cash+Card' && (cashAmount !== (sale.cashAmount ?? 0) || cardAmount !== (sale.cardAmount ?? 0)));

  const setLine = (id: string, patch: Partial<CartItem>) =>
    setItems(prev => prev.map(i => (i.id === id ? { ...i, ...patch } : i)));

  const pickMethod = (m: PaymentMethod) => {
    setPaymentMethod(m);
    if (m === 'Cash+Card' && cashAmount + cardAmount === 0) { setCashAmount(totals.total); setCardAmount(0); }
  };

  const save = async () => {
    if (problem || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(edit);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The bill could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]" role="dialog" aria-label={`Edit sale ${sale.invoiceNumber}`}>
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-amber-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-100 rounded-full text-amber-600"><Edit2 size={20} /></div>
            <div>
              <h3 className="font-bold text-slate-800">Edit Sale #{sale.invoiceNumber}</h3>
              <p className="text-xs text-slate-500">Items, discounts and payment method. Reports, accounting and the owner app update with it.</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Close"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {locked && (
            <p className="flex items-start gap-2 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
              <Lock size={14} className="mt-0.5 flex-shrink-0" />
              This bill used an offer, so its items stay as sold. You can still change the discount and the payment method.
            </p>
          )}

          {items.map(item => {
            const unitDisc = Math.min(item.discount || 0, item.price);
            const lineTotal = (item.price - unitDisc) * item.quantity - (item.offerDiscount ?? 0);
            return (
              <div key={item.id} className="flex flex-wrap items-center gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex-1 min-w-[10rem]">
                  <h4 className="font-bold text-slate-800">{item.name}</h4>
                  <p className="text-xs text-slate-500">{fmtCurrency(item.price)} each</p>
                  {(item.size || item.color) && (
                    <div className="flex gap-2 mt-1">
                      {item.size && <span className="text-xs bg-white px-2 py-0.5 rounded border border-slate-200">{item.size}</span>}
                      {item.color && <span className="text-xs bg-white px-2 py-0.5 rounded border border-slate-200">{item.color}</span>}
                    </div>
                  )}
                  {(item.offerDiscount ?? 0) > 0 && <p className="text-xs text-emerald-700 mt-1">Offer −{fmtCurrency(item.offerDiscount!)}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <button disabled={locked || item.quantity <= 1} onClick={() => setLine(item.id, { quantity: item.quantity - 1 })}
                    className="p-1.5 bg-slate-200 hover:bg-slate-300 rounded-lg transition-colors disabled:opacity-40" aria-label="Less"><Minus size={16} /></button>
                  <span className="w-10 text-center font-bold text-slate-900">{item.quantity}</span>
                  <button disabled={locked} onClick={() => setLine(item.id, { quantity: item.quantity + 1 })}
                    className="p-1.5 bg-slate-200 hover:bg-slate-300 rounded-lg transition-colors disabled:opacity-40" aria-label="More"><Plus size={16} /></button>
                </div>
                <label className="text-xs text-slate-500 flex flex-col">
                  Item discount (each)
                  <input type="number" min={0} max={item.price} value={item.discount || 0}
                    onChange={e => setLine(item.id, { discount: Math.min(num(e.target.value), item.price) })}
                    className="w-28 mt-0.5 px-2 py-1 border border-slate-300 rounded-lg text-right text-sm text-slate-900" />
                </label>
                <div className="text-right min-w-[90px]">
                  <p className="font-bold text-slate-900">{fmtCurrency(lineTotal)}</p>
                  {unitDisc > 0 && <p className="text-xs text-slate-400 line-through">{fmtCurrency(item.price * item.quantity)}</p>}
                </div>
                <button disabled={locked || items.length === 1} onClick={() => setItems(prev => prev.filter(i => i.id !== item.id))}
                  className="p-2 bg-red-100 hover:bg-red-200 text-red-600 rounded-lg transition-colors disabled:opacity-40" aria-label="Remove item"><Trash2 size={16} /></button>
              </div>
            );
          })}

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex justify-between text-sm text-slate-600"><span>Subtotal</span><span className="font-bold">{fmtCurrency(totals.subtotal)}</span></div>
            {totals.offerDiscount > 0 && (
              <div className="flex justify-between text-sm text-emerald-700"><span>Offers</span><span>−{fmtCurrency(totals.offerDiscount)}</span></div>
            )}
            {totals.itemDiscount > 0 && (
              <div className="flex justify-between text-sm text-slate-600"><span>Item discounts</span><span>−{fmtCurrency(totals.itemDiscount)}</span></div>
            )}
            <div className="flex justify-between items-center text-sm">
              <label htmlFor="edit-bill-discount" className="text-slate-600">Bill discount</label>
              <input id="edit-bill-discount" type="number" min={0} value={billDiscount}
                onChange={e => setBillDiscount(num(e.target.value))}
                className="w-32 px-3 py-1 border border-slate-300 rounded-lg text-right" />
            </div>
            <div className="flex justify-between items-center text-sm">
              <label htmlFor="edit-payment" className="text-slate-600">Payment method</label>
              <select id="edit-payment" value={paymentMethod} onChange={e => pickMethod(e.target.value as PaymentMethod)}
                className="w-44 px-3 py-1.5 border border-slate-300 rounded-lg bg-white">
                {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            {paymentMethod === 'Cash+Card' && (
              <div className="flex justify-end gap-3 text-sm">
                <label className="flex items-center gap-2 text-slate-600">Cash
                  <input type="number" min={0} value={cashAmount} onChange={e => setCashAmount(num(e.target.value))}
                    className="w-28 px-2 py-1 border border-slate-300 rounded-lg text-right" />
                </label>
                <label className="flex items-center gap-2 text-slate-600">Card
                  <input type="number" min={0} value={cardAmount} onChange={e => setCardAmount(num(e.target.value))}
                    className="w-28 px-2 py-1 border border-slate-300 rounded-lg text-right" />
                </label>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold text-slate-900 pt-2 border-t border-slate-200">
              <span>Total</span>
              <span>
                {totals.total !== sale.totalAmount && <span className="mr-2 text-sm font-normal text-slate-400 line-through">{fmtCurrency(sale.totalAmount)}</span>}
                {fmtCurrency(totals.total)}
              </span>
            </div>
            {(error || (problem && changed)) && <p className="text-sm text-red-600" role="alert">{error || problem}</p>}
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 flex gap-3 bg-white">
          <button onClick={onClose} className="flex-1 py-3 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 font-medium transition-colors">Cancel</button>
          <button onClick={save} disabled={!!problem || !changed || saving}
            className="flex-1 py-3 bg-amber-500 text-white rounded-xl hover:bg-amber-600 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            {saving ? 'Saving…' : 'Update Sale'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default EditSaleModal;
