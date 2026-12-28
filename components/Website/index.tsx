import React, { useEffect, useMemo, useState } from 'react';
import { Globe, RefreshCw, Search, ChevronDown, ChevronRight, Pencil } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import TabButton from '../shared/TabButton';
import AlertPopup from '../shared/AlertPopup';
import { fmtCurrency } from '../../utils/formatters';
import { webGroupKey } from '../../utils/webGrouping';
import { extractDbErrorMessage } from '../../utils/errors';
import OrdersTab from './OrdersTab';
import SettingsTab from './SettingsTab';
import HeroTab from './HeroTab';
import UrgencyField from './UrgencyField';
import ProductPageEditor from './ProductPageEditor';
import CategoriesTab from './CategoriesTab';
import type { WebGroupSummary } from '../../services/db/web';
import * as db from '../../services/supabaseService';
import type { Product } from '../../types';

// Website section (docs/map/website.md): orders (with lifecycle actions), "On website" publishing, and store settings.
// Home banner = the big picture/video carousel on the store's home page. Products → Edit page = a product page's text,
// price, photos and categories (ProductPageEditor); Categories = the store's category pages (CategoriesTab).
type Tab = 'ORDERS' | 'PRODUCTS' | 'CATEGORIES' | 'BANNER' | 'SETTINGS';

const Website: React.FC = () => {
  const { products, webStoreStatus, webVariantLinks, webOrders, refreshWebsite, setProductOnWebsite, currentBranch, clearWebNewOrders } = useStore();
  const [tab, setTab] = useState<Tab>('ORDERS');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  // groupId -> the "Only N left" number shown on the store (only groups that have one)
  const [urgency, setUrgency] = useState<Record<string, number>>({});
  // groupId -> is the page live, how many photos (for the row's note and the "Show page" button)
  const [pages, setPages] = useState<Record<string, WebGroupSummary>>({});
  const [editing, setEditing] = useState<{ groupId: string; items: Product[] } | null>(null);

  const loadPages = async () => setPages(await db.fetchWebGroupSummaries().catch(() => ({})));

  const load = async () => {
    setLoading(true);
    try {
      await refreshWebsite();
      // Separate and forgiving: a failure here must not hide the orders and products.
      const [u] = await Promise.all([db.fetchWebUrgency().catch(() => ({})), loadPages()]);
      setUrgency(u);
    } catch (err) {
      setError(extractDbErrorMessage(err, 'Could not load website data. Check the connection.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); clearWebNewOrders(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  const showPage = async (groupId: string) => {
    try {
      await db.setWebGroupPublished(groupId, true);
      await loadPages();
      void db.refreshStoreCache(['catalog']);
    } catch (err) {
      setError(extractDbErrorMessage(err, 'Could not show the page. Check the connection.'));
    }
  };

  const toggle = async (productIds: string[], published: boolean) => {
    setBusy(prev => ({ ...prev, ...Object.fromEntries(productIds.map(id => [id, true])) }));
    try {
      // One at a time: each call may create the group, and the first must exist before the rest.
      for (const id of productIds) await setProductOnWebsite(id, published);
      if (published) await loadPages(); // a first tick creates the page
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
      {editing && (
        <ProductPageEditor
          groupId={editing.groupId}
          colours={[...new Set(editing.items.map(p => (p.color ?? '').trim()).filter(Boolean))]}
          posPrices={{ min: Math.min(...editing.items.map(p => p.price)), max: Math.max(...editing.items.map(p => p.price)) }}
          onClose={() => setEditing(null)}
          onSaved={() => void loadPages()}
          onError={setError}
        />
      )}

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
        <TabButton<Tab> id="CATEGORIES" label="Categories" activeTab={tab} onSelect={setTab} />
        <TabButton<Tab> id="BANNER" label="Home banner" activeTab={tab} onSelect={setTab} />
        <TabButton<Tab> id="SETTINGS" label="Settings" activeTab={tab} onSelect={setTab} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'ORDERS' && (
          <OrdersTab orders={webOrders} loading={loading} onChanged={refreshWebsite} onError={setError} />
        )}

        {tab === 'PRODUCTS' && (
          <div>
            <p className="mb-3 text-xs text-slate-500">
              Each name below is one product page on the website; its colours and sizes are the POS products under it.
              Tick the ones to sell online, then press Edit page to add its photos, website text, price and categories.
              A page stays hidden until “Show this page on the website” is ticked in Edit page (or Show page here).
              New products are added in Inventory first.
              The “Only __ left” box puts that number under the product on the website to nudge buyers: it shows exactly what you type
              (not the real stock), and a product that is really sold out still says Sold out. Leave it empty to switch it off.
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
                const groupId = items.map(p => webVariantLinks[p.id]).find(l => l?.isPublished)?.groupId;
                const page = groupId ? pages[groupId] : undefined;
                return (
                  <li key={key}>
                    <div className="flex items-center gap-3 px-3 py-2">
                      <button onClick={() => setOpen(prev => ({ ...prev, [key]: !prev[key] }))} className="text-slate-400" aria-label="Show variants">
                        {open[key] ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">{key}</p>
                        <p className="text-xs text-slate-400">
                          {items.length} variant{items.length === 1 ? '' : 's'} · {onCount} on website
                          {page && <> · {page.photos} photo{page.photos === 1 ? '' : 's'} · {page.isPublished ? <span className="text-emerald-600">page live</span> : <span className="text-amber-600">page hidden</span>}</>}
                        </p>
                      </div>
                      {groupId && page && !page.isPublished && (
                        <button onClick={() => void showPage(groupId)} className="rounded-lg border border-amber-300 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50">
                          Show page
                        </button>
                      )}
                      {groupId && (
                        <button
                          onClick={() => setEditing({ groupId, items })}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                        >
                          <Pencil size={12} /> Edit page
                        </button>
                      )}
                      {groupId && (
                        <UrgencyField
                          groupId={groupId} value={urgency[groupId]} onError={setError}
                          onSaved={(g, n) => setUrgency(prev => { const next = { ...prev }; if (n === null) delete next[g]; else next[g] = n; return next; })}
                        />
                      )}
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

        {tab === 'CATEGORIES' && <CategoriesTab onError={setError} />}

        {tab === 'BANNER' && <HeroTab onError={setError} />}

        {tab === 'SETTINGS' && <SettingsTab onError={setError} />}
      </div>
    </div>
  );
};

export default Website;
