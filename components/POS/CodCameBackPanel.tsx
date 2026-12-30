import React, { useEffect, useState } from 'react';
import { PackageX, Loader2 } from 'lucide-react';
import type { ExchangeRecord, SalesRecord } from '../../types';
import { fmtCurrency } from '../../utils/formatters';
import { checkCodCancel, type CodCancelCheck } from '../../utils/codReturn';

interface Props {
  sale: SalesRecord;
  /** Reads the bill's returns/exchanges fresh from the database (the local list only holds ~2 weeks). */
  loadLinkedExchanges: (saleId: string) => Promise<ExchangeRecord[]>;
  /** Voids the bill: restores stock, reverses loyalty, removes the bill. */
  cancelBill: (saleId: string) => Promise<void>;
  onCancelled: (sale: SalesRecord) => void;
}

/**
 * Shown on the returns screen when the chosen bill was Cash on Delivery.
 * A COD parcel that comes back was never paid for, so it is cancelled rather than
 * refunded: nothing is counted as cash paid out, and the bill leaves the sales of
 * the month it was made in.
 */
const CodCameBackPanel: React.FC<Props> = ({ sale, loadLinkedExchanges, cancelBill, onCancelled }) => {
  const [check, setCheck] = useState<CodCancelCheck | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCheck(null);
    setCheckError(null);
    setConfirming(false);
    setError(null);
    if (sale.paymentMethod !== 'COD') { setCheck({ show: false }); return; }
    loadLinkedExchanges(sale.id)
      .then(exchanges => { if (!cancelled) setCheck(checkCodCancel(sale, exchanges)); })
      .catch(() => { if (!cancelled) setCheckError("Couldn't check this bill's returns. Check the internet connection and pick the bill again."); });
    return () => { cancelled = true; };
  }, [sale, loadLinkedExchanges]);

  if (sale.paymentMethod !== 'COD') return null;
  if (check && !check.show) return null;

  const handleCancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await cancelBill(sale.id);
      onCancelled(sale);
    } catch (err) {
      setError(err instanceof Error && err.message ? `Couldn't cancel the bill: ${err.message}` : "Couldn't cancel the bill. Check the internet connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-3 p-3 rounded-lg border border-violet-200 bg-violet-50" data-testid="cod-came-back">
      <div className="flex items-start gap-2">
        <PackageX size={16} className="text-violet-600 mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-slate-800">COD parcel came back?</p>
          <p className="text-xs text-slate-600 mt-0.5">
            Cancel the bill instead of refunding. The stock goes back, the bill comes off the sales for the day it was made,
            and no cash refund is recorded, since the money was never collected.
          </p>

          {!check && !checkError && (
            <p className="text-xs text-slate-500 mt-2 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Checking this bill…</p>
          )}
          {checkError && <p className="text-xs text-red-600 mt-2">{checkError}</p>}
          {check && check.show && check.canCancel === false && (
            <p className="text-xs text-amber-700 mt-2" data-testid="cod-came-back-blocked">{check.reason}</p>
          )}

          {check && check.show && check.canCancel && !confirming && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="mt-2 px-3 py-1.5 text-xs font-bold rounded-lg bg-violet-600 text-white hover:bg-violet-700"
            >
              Cancel this bill
            </button>
          )}

          {check && check.show && check.canCancel && confirming && (
            <div className="mt-2 p-2 rounded-lg bg-white border border-violet-200">
              <p className="text-xs text-slate-700">
                Cancel <span className="font-bold">{sale.invoiceNumber}</span> for <span className="font-bold">{fmtCurrency(sale.totalAmount)}</span>?
                All {sale.items.reduce((n, i) => n + i.quantity, 0)} item(s) go back into stock and the bill is removed.
              </p>
              {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => { setConfirming(false); setError(null); }}
                  disabled={busy}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Keep the bill
                </button>
                <button
                  type="button"
                  onClick={() => void handleCancel()}
                  disabled={busy}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-1"
                >
                  {busy ? <><Loader2 size={12} className="animate-spin" /> Cancelling…</> : 'Yes, cancel the bill'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CodCameBackPanel;
