import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRightLeft, RotateCcw, Search, X } from 'lucide-react';
import './style.css';
import CodCameBackPanel from '../components/POS/CodCameBackPanel';
import AlertPopup from '../components/shared/AlertPopup';
import { fmtCurrency } from '../utils/formatters';
import type { ExchangeRecord, SalesRecord } from '../types';

// Sample data only. Nothing here talks to a database.
const SALES: SalesRecord[] = [
  { id: 's1', invoiceNumber: 'INV-100231', date: '2026-12-18T11:20:00', paymentMethod: 'COD', customerName: 'Sample customer A',
    items: [{ id: 'p1', name: 'Linen shirt', price: 4990, quantity: 1 }, { id: 'p2', name: 'Relax pant', price: 7990, quantity: 1 }],
    subtotal: 12980, discount: 0, tax: 0, totalAmount: 12980, totalCost: 9000, branchId: 'b1', branchName: 'Test branch' } as SalesRecord,
  { id: 's2', invoiceNumber: 'INV-100198', date: '2026-12-12T15:05:00', paymentMethod: 'COD', customerName: 'Sample customer B',
    items: [{ id: 'p3', name: 'Chino', price: 5490, quantity: 2 }],
    subtotal: 10980, discount: 0, tax: 0, totalAmount: 10980, totalCost: 9000, branchId: 'b1', branchName: 'Test branch' } as SalesRecord,
  { id: 's3', invoiceNumber: 'INV-100150', date: '2026-12-10T10:00:00', paymentMethod: 'Cash', customerName: 'Sample customer C',
    items: [{ id: 'p1', name: 'Linen shirt', price: 4990, quantity: 1 }],
    subtotal: 4990, discount: 0, tax: 0, totalAmount: 4990, totalCost: 2800, branchId: 'b1', branchName: 'Test branch' } as SalesRecord,
];
const EXCHANGES: ExchangeRecord[] = [
  { id: 'e1', exchangeNumber: 'EX-SAMPLE1', originalSaleId: 's2', returnedItems: [], newItems: [] } as unknown as ExchangeRecord,
];

const App = () => {
  const params = new URLSearchParams(location.search);
  const [sales, setSales] = useState(SALES);
  const [selected, setSelected] = useState<SalesRecord | null>(SALES.find(s => s.id === (params.get('bill') || 's1')) ?? null);
  const [popup, setPopup] = useState<string | null>(null);
  return (
    <div className="min-h-screen flex items-start justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-amber-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-100 rounded-full text-amber-600"><ArrowRightLeft size={20} /></div>
            <div>
              <h3 className="font-bold text-slate-800">Product Exchange</h3>
              <p className="text-xs text-slate-500">Return old products and issue new ones · test page, sample data</p>
            </div>
          </div>
          <X size={20} className="text-slate-400" />
        </div>
        <div className="p-6">
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <h4 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
              <RotateCcw size={14} className="text-amber-500" /> Step 1: Select Original Sale <span className="text-xs font-normal text-slate-400">(optional)</span>
            </h4>
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input readOnly placeholder="Search by invoice # or customer name..." className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg" />
            </div>
            <div className="space-y-1">
              {sales.map(sale => (
                <button key={sale.id} onClick={() => setSelected(sale)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-sm ${selected?.id === sale.id ? 'bg-amber-100 border border-amber-300' : 'hover:bg-white border border-transparent'}`}>
                  <div><span className="font-mono text-xs text-amber-600 font-bold">{sale.invoiceNumber}</span><span className="text-slate-600 ml-2">{sale.customerName}</span><span className="text-[10px] text-slate-400 ml-2">{sale.paymentMethod}</span></div>
                  <div className="text-right"><span className="font-bold text-slate-800">{fmtCurrency(sale.totalAmount)}</span><span className="text-[10px] text-slate-400 ml-2">{new Date(sale.date).toLocaleDateString('en-GB')}</span></div>
                </button>
              ))}
            </div>
            {selected && (
              <div className="mt-3 p-3 bg-white rounded-lg border border-amber-200">
                <p className="text-xs font-bold text-slate-500 uppercase mb-2">Select items to return from {selected.invoiceNumber}</p>
                {selected.paymentMethod === 'COD' && (
                  <CodCameBackPanel
                    sale={selected}
                    loadLinkedExchanges={async id => EXCHANGES.filter(e => e.originalSaleId === id)}
                    cancelBill={() => new Promise(r => setTimeout(r, 700))}
                    onCancelled={s => { setSales(prev => prev.filter(x => x.id !== s.id)); setSelected(null); setPopup(`Bill ${s.invoiceNumber} cancelled. The items are back in stock and the bill is off the sales.`); }}
                  />
                )}
                {selected.items.map((it, i) => (
                  <div key={i} className="flex items-center justify-between p-2 text-sm"><span className="text-slate-700">{it.name} × {it.quantity}</span><span className="text-slate-500">{fmtCurrency(it.price)}</span></div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      {popup && <AlertPopup message={popup} type="warning" title="Bill cancelled" onClose={() => setPopup(null)} />}
    </div>
  );
};
createRoot(document.getElementById('root')!).render(<App />);
