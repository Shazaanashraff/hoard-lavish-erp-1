import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import ProductPageEditor from '../components/Website/ProductPageEditor';
import CategoriesTab from '../components/Website/CategoriesTab';

const App = () => {
  const [open, setOpen] = useState(new URLSearchParams(location.search).has('edit'));
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <p className="rounded bg-amber-100 px-3 py-2 text-xs text-amber-900">Test page: POS Website screens with sample data. Nothing is saved anywhere.</p>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-3 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">NT RELAX PANT</p>
            <p className="text-xs text-slate-400">6 variants · 6 on website · 1 photo · <span className="text-amber-600">page hidden</span></p>
          </div>
          <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600">Edit page</button>
        </div>
      </div>
      <h3 className="text-sm font-bold">Categories tab</h3>
      <CategoriesTab onError={setMsg} />
      {open && <ProductPageEditor groupId="g1" colours={['Black', 'Olive', 'Stone']} posPrices={{ min: 5790, max: 5790 }} onClose={() => setOpen(false)} onSaved={() => {}} onError={setMsg} />}
    </div>
  );
};
createRoot(document.getElementById('root')!).render(<App />);
