import React, { useEffect, useMemo, useState } from 'react';
import { Globe, RefreshCw, Search, ChevronDown, ChevronRight } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import TabButton from '../shared/TabButton';
import AlertPopup from '../shared/AlertPopup';
import { fmtCurrency } from '../../utils/formatters';
import { webGroupKey } from '../../utils/webGrouping';
import { extractDbErrorMessage } from '../../utils/errors';
import type { Product } from '../../types';

// Website section (docs/map/website.md). Groundwork: orders list + "On website" publishing.
// Collections, media, discounts, analytics and settings tabs land with the store build.
type Tab = 'ORDERS' | 'PRODUCTS' | 'SETTINGS';

const STATUS_STYLE: Record<string, string> = {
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

const Website: React.FC = () => {
  const { products, webStoreStatus, webVariantLinks, webOrders, refreshWebsite, setProductOnWebsite, currentBranch } = useStore();
  const [tab, setTab] = useState<Tab>('ORDERS');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const load = async () => {
    setLoading(true);
    try {
      await refreshWebsite();
    } catch (err) {
      setError(extractDbErrorMessage(err, 'Could not load website data. Check the connection.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Preview of how POS products group into website products (same rule as the database).
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, Product[]>();
    for (const p of products) {
      if (q && !p.name.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) continue;
      const key = webGroupKey(p.name, p.size);
      const list = map.get(key) ?? [];
      list.push(p);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [products, query]);

  const publishedCount = Object.values(webVariantLinks).filter(l => l.isPublished).length;

  const toggle = async (productIds: string[], published: boolean) => {
    setBusy(prev => ({ ...prev, ...Object.fromEntries(productIds.map(id => [id, true])) }));
    try {
      // One at a time: each call may create the group, and the first must exist before the rest.
      for (const id of productIds) await setProductOnWebsite(id, published);
    } catch (err) {
      setError(extractDbErrorMessage(err, 'Could not update the website. Check the connection.'));
    } finally {
      setBusy(prev => {
        const next = { ...prev };
        for (const id of productIds) delete next[id];
        return next;
      });
    }
  };

  if (webStoreStatus === 'missing') {
    return (
      <div className="p-6">
        <div className="max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">The website isn't set up on this database yet.</p>
          <p className="mt-1">Run migration <code>025_web_store.sql</code> in the Supabase SQL Editor, then open this page again.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col p-4 md:p-6">
      {error && <AlertPopup message={error} type="error" title="Website" onClose={() => setError(null)} />}

      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Globe className="text-amber-600" size={24} />
          <div>
            <h2 className="text-xl font-bold text-slate-900">Website</h2>
            <p className="text-xs text-slate-500">hoardlavish.com · orders ship from {currentBranch.name}</p>
          </div>
        </div>
        <button
          onClick={() => void load()}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        <TabButton<Tab> id="ORDERS" label={`Orders (${webOrders.length})`} activeTab={tab} onSelect={setTab} />
        <TabButton<Tab> id="PRODUCTS" label={`Products (${publishedCount} on web)`} activeTab={tab} onSelect={setTab} />
        <TabButton<Tab> id="SETTINGS" label="Settings" activeTab={tab} onSelect={setTab} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'ORDERS' && (
          webOrders.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">{loading ? 'Loading…' : 'No website orders yet.'}</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-2">Order</th><th>Customer</th><th className="hidden md:table-cell">Source</th>
                  <th>Payment</th><th className="text-right">Total</th><th className="text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {webOrders.map(o => (
                  <tr key={o.id} className="border-t border-slate-100">
                    <td className="py-2">
                      <p className="font-semibold text-slate-800">{o.orderNumber}</p>
                      <p className="text-xs text-slate-400">{new Date(o.placedAt).toLocaleString()} · {o.fulfilment === 'PICKUP' ? 'Pick-up' : 'Delivery'}</p>
                    </td>
                    <td><p>{o.customerName || '—'}</p><p className="text-xs text-slate-400">{o.phone}</p></td>
                    <td className="hidden md:table-cell text-xs text-slate-500">{o.source || 'direct'}{o.campaign ? ` · ${o.campaign}` : ''}</td>
                    <td className="text-xs">{o.paymentMethod}<br /><span className="text-slate-400">{o.paymentStatus}</span></td>
                    <td className="text-right font-medium">{fmtCurrency(o.totalAmount)}</td>
                    <td className="text-right">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[o.status] ?? 'bg-slate-100'}`}>{o.status.replace('_', ' ')}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}

        {tab === 'PRODUCTS' && (
          <div>
            <p className="mb-3 text-xs text-slate-500">
              Each name below is one product page on the website; its colours and sizes are the POS products under it.
              Tick the ones to sell online. New products are added in Inventory first.
            </p>
            <div className="relative mb-3">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search products"
                className="w-full rounded-lg border border-slate-200 py-2 pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-slate-200"
              />
            </div>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {groups.map(([key, items]) => {
                const onCount = items.filter(p => webVariantLinks[p.id]?.isPublished).length;
                const all = onCount === items.length;
                const anyBusy = items.some(p => busy[p.id]);
                return (
                  <li key={key}>
                    <div className="flex items-center gap-3 px-3 py-2">
                      <button onClick={() => setOpen(prev => ({ ...prev, [key]: !prev[key] }))} className="text-slate-400" aria-label="Show variants">
                        {open[key] ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">{key}</p>
                        <p className="text-xs text-slate-400">{items.length} variant{items.length === 1 ? '' : 's'} · {onCount} on website</p>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={all}
                          disabled={anyBusy || webStoreStatus !== 'ready'}
                          ref={el => { if (el) el.indeterminate = onCount > 0 && !all; }}
                          onChange={() => void toggle(items.map(p => p.id), !all)}
                        />
                        On website
                      </label>
                    </div>
                    {open[key] && (
                      <ul className="bg-slate-50 px-10 py-1">
                        {items.map(p => (
                          <li key={p.id} className="flex items-center justify-between py-1 text-xs">
                            <span className="text-slate-600">{[p.color, p.size].filter(Boolean).join(' / ') || p.name} · {fmtCurrency(p.price)} · stock {p.stock}</span>
                            <input
                              type="checkbox"
                              checked={!!webVariantLinks[p.id]?.isPublished}
                              disabled={!!busy[p.id] || webStoreStatus !== 'ready'}
                              onChange={e => void toggle([p.id], e.target.checked)}
                              aria-label={`${p.name} on website`}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {tab === 'SETTINGS' && (
          <div className="max-w-xl text-sm text-slate-600">
            <p>Website settings (fulfilment branch, pick-up, low-stock threshold, size chart, checkout additions, shipping rates, coupons) arrive with the store build.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Website;
