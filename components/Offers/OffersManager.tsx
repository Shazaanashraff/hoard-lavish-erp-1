import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Edit2, Trash2, Copy, Pause, Play, BarChart3, X, Tag, AlertTriangle, CheckCircle, Upload, Globe } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import type { Offer, OfferType, Product } from '../../types';
import { fetchSalesSummary, fetchWebOfferBanner, saveWebOfferBanner, uploadWebMedia, refreshStoreCache, forgetStoreLink } from '../../services/supabaseService';
import { DEFAULT_OFFER_BANNER, OFFER_CTA_MAX, type OfferBannerData } from '../../web/lib/offer-banner-core';
import { fmtCurrency } from '../../utils/formatters';
import { makeUuid } from '../../utils/ids';
import { OFFER_TYPE_LABELS, describeOffer, getOfferStatus, localDateString, type OfferStatus } from '../../utils/offers';
import ConfirmDialog from '../shared/ConfirmDialog';
import ProductVariantPicker from './ProductVariantPicker';

const STATUS_STYLE: Record<OfferStatus, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  SCHEDULED: 'bg-blue-100 text-blue-700',
  PAUSED: 'bg-amber-100 text-amber-700',
  ENDED: 'bg-slate-100 text-slate-500',
  DELETED: 'bg-red-100 text-red-600',
};

const TYPE_HELP: Record<OfferType, string> = {
  BUY_X_GET_Y: 'e.g. Buy 1 Get 1 Free, Buy 2 Get 3 Free, Buy 2 Get 1 at 50% — on the same products',
  BUY_A_GET_B: 'e.g. Buy a pant, get a belt free — the free items are a different list',
  PERCENT_OFF: 'e.g. 20% off every selected item',
  FIXED_OFF: 'e.g. LKR 500 off each selected item',
  BUNDLE_PRICE: 'e.g. Any 3 t-shirts for LKR 5,000',
};

const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return localDateString(d);
};

const blankOffer = (): Offer => {
  const today = localDateString();
  return {
    id: makeUuid(), name: '', description: '', type: 'BUY_X_GET_Y',
    buyQty: 1, getQty: 1, discountPct: 100, amount: 0, bundleQty: 3, bundlePrice: 0,
    productIds: [], getProductIds: [], branchIds: null,
    startDate: today, endDate: addDays(today, 6),
    isPaused: false, priority: 0, createdAt: '', updatedAt: '', deletedAt: null,
  };
};

const avg = (xs: number[]) => xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0;

/**
 * What one "deal" earns at the average price/cost of the ticked products, so the
 * admin sees a loss before the offer goes live (e.g. buy 2 get 3 on 5,000 pants
 * costing 1,500: pays 10,000 for 5, cost 7,500, profit 2,500 → 2,000 per item).
 */
const dealPreview = (o: Offer, byId: Map<string, Product>) => {
  const pick = (ids: string[]) => ids.map(id => byId.get(id)).filter((p): p is Product => !!p);
  const buy = pick(o.productIds);
  if (buy.length === 0) return null;
  const price = avg(buy.map(p => p.price)), cost = avg(buy.map(p => p.costPrice));
  const keep = 1 - Math.min(100, Math.max(0, o.discountPct)) / 100;
  let units = 1, pays = price, totalCost = cost;
  switch (o.type) {
    case 'BUY_X_GET_Y':
      units = o.buyQty + o.getQty;
      pays = o.buyQty * price + o.getQty * price * keep;
      totalCost = units * cost;
      break;
    case 'BUY_A_GET_B': {
      const get = pick(o.getProductIds);
      if (get.length === 0) return null;
      const gPrice = avg(get.map(p => p.price)), gCost = avg(get.map(p => p.costPrice));
      units = o.buyQty + o.getQty;
      pays = o.buyQty * price + o.getQty * gPrice * keep;
      totalCost = o.buyQty * cost + o.getQty * gCost;
      break;
    }
    case 'PERCENT_OFF': pays = price * (1 - o.discountPct / 100); break;
    case 'FIXED_OFF': pays = Math.max(0, price - o.amount); break;
    case 'BUNDLE_PRICE': units = o.bundleQty; pays = o.bundlePrice; totalCost = units * cost; break;
  }
  return { units, pays, totalCost, profit: pays - totalCost, perUnit: pays / units, costPerUnit: totalCost / units };
};

const validate = (o: Offer): string | null => {
  if (!o.name.trim()) return 'Give the offer a name.';
  if (!o.startDate || !o.endDate) return 'Pick a start and end date.';
  if (o.endDate < o.startDate) return 'End date must be on or after the start date.';
  if (o.productIds.length === 0) return 'Tick at least one product.';
  if (o.type === 'BUY_X_GET_Y' || o.type === 'BUY_A_GET_B') {
    if (o.buyQty < 1 || o.getQty < 1) return 'Buy and Get quantities must be at least 1.';
    if (!(o.discountPct > 0 && o.discountPct <= 100)) return 'Discount on the free items must be 1–100%.';
  }
  if (o.type === 'BUY_A_GET_B' && o.getProductIds.length === 0) return 'Tick the items the customer gets.';
  if (o.type === 'PERCENT_OFF' && !(o.discountPct > 0 && o.discountPct <= 100)) return 'Percent must be 1–100.';
  if (o.type === 'FIXED_OFF' && !(o.amount > 0)) return 'Enter the amount off each item.';
  if (o.type === 'BUNDLE_PRICE' && (o.bundleQty < 2 || !(o.bundlePrice > 0))) return 'Bundle needs 2+ items and a price.';
  return null;
};

interface OfferResults { bills: number; discount: number; revenue: number; cost: number; }

const OffersManager: React.FC = () => {
  const { offers, saveOffer, deleteOffer, products, branches, categories, brands } = useStore();
  const [editing, setEditing] = useState<Offer | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Offer | null>(null);
  const [showEnded, setShowEnded] = useState(false);
  const [results, setResults] = useState<Record<string, OfferResults | 'loading' | 'error'>>({});
  // what the website shows besides name/note/products (picture, button text, show on Home). Own row, saved with the offer.
  const [banner, setBanner] = useState<OfferBannerData>({ ...DEFAULT_OFFER_BANNER });
  const [bannerDirty, setBannerDirty] = useState(false);
  const [bannerBusy, setBannerBusy] = useState<number | null>(null); // upload percent
  const [bannerNote, setBannerNote] = useState<string | null>(null);
  const pictureRef = useRef<HTMLInputElement>(null);

  const today = localDateString();
  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);

  const sorted = useMemo(() => {
    const rank: Record<OfferStatus, number> = { ACTIVE: 0, SCHEDULED: 1, PAUSED: 2, ENDED: 3, DELETED: 4 };
    return [...offers]
      .filter(o => showEnded || getOfferStatus(o, today) !== 'ENDED')
      .sort((a, b) => rank[getOfferStatus(a, today)] - rank[getOfferStatus(b, today)] || a.startDate.localeCompare(b.startDate));
  }, [offers, showEnded, today]);

  const endedCount = offers.filter(o => getOfferStatus(o, today) === 'ENDED').length;

  const editingId = editing?.id ?? null;
  const isSaved = !!editing && offers.some(o => o.id === editing.id);
  useEffect(() => {
    setBanner({ ...DEFAULT_OFFER_BANNER }); setBannerDirty(false); setBannerBusy(null); setBannerNote(null);
    if (!editingId || !isSaved) return;
    let live = true;
    fetchWebOfferBanner(editingId).then(b => { if (live) setBanner(b); }).catch(() => { /* website not set up: keep the defaults */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);
  const setBannerField = (patch: Partial<OfferBannerData>) => { setBanner(b => ({ ...b, ...patch })); setBannerDirty(true); };
  const uploadPicture = async (file: File | undefined) => {
    if (pictureRef.current) pictureRef.current.value = '';
    if (!file) return;
    setBannerNote(null); setBannerBusy(0);
    try {
      const up = await uploadWebMedia(file, 'IMAGE', setBannerBusy);
      setBannerField({ imageUrl: up.url });
    } catch (err) {
      setBannerNote(err instanceof Error && err.message ? err.message : 'The upload failed.');
    } finally { setBannerBusy(null); }
  };

  const openNew = () => { setEditing(blankOffer()); setFormError(null); };
  const openEdit = (o: Offer) => { setEditing({ ...o }); setFormError(null); };
  const duplicate = (o: Offer) => {
    const start = today > o.startDate ? today : o.startDate;
    const length = Math.round((new Date(o.endDate).getTime() - new Date(o.startDate).getTime()) / 86_400_000);
    setEditing({ ...o, id: makeUuid(), name: `${o.name} (copy)`, startDate: start, endDate: addDays(start, length), isPaused: false, createdAt: '', updatedAt: '', deletedAt: null });
    setFormError(null);
  };

  const submit = async () => {
    if (!editing) return;
    const cleaned: Offer = {
      ...editing,
      name: editing.name.trim(),
      getProductIds: editing.type === 'BUY_A_GET_B' ? editing.getProductIds : [],
      branchIds: editing.branchIds && editing.branchIds.length > 0 ? editing.branchIds : null,
    };
    const err = validate(cleaned);
    if (err) { setFormError(err); return; }
    saveOffer(cleaned);
    if (bannerDirty) {
      try {
        await saveWebOfferBanner(cleaned.id, banner);
        forgetStoreLink();
        void refreshStoreCache(['catalog', 'offers', 'home']);
      } catch (e) {
        setFormError(`The offer is saved, but its website banner could not be saved: ${e instanceof Error ? e.message : 'check the connection'}. Try Save again.`);
        return;
      }
    } else {
      void refreshStoreCache(['catalog', 'offers', 'home']);
    }
    setEditing(null);
  };

  // On demand only (egress): pull the offer period's sales summary and keep bills that used it.
  const loadResults = async (o: Offer) => {
    setResults(r => ({ ...r, [o.id]: 'loading' }));
    try {
      const rows = await fetchSalesSummary({ dateFrom: o.startDate, dateTo: `${o.endDate}T23:59:59.999`, extended: true });
      const acc: OfferResults = { bills: 0, discount: 0, revenue: 0, cost: 0 };
      for (const row of rows) {
        const hit = (row.appliedOffers ?? []).find(a => a.offerId === o.id);
        if (!hit) continue;
        acc.bills += 1;
        acc.discount += hit.discount;
        acc.revenue += row.totalAmount;
        acc.cost += row.totalCost;
      }
      setResults(r => ({ ...r, [o.id]: acc }));
    } catch {
      setResults(r => ({ ...r, [o.id]: 'error' }));
    }
  };

  const branchLabel = (o: Offer) => !o.branchIds || o.branchIds.length === 0
    ? 'All branches'
    : o.branchIds.map(id => branches.find(b => b.id === id)?.name ?? '?').join(', ');

  const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  const preview = editing ? dealPreview(editing, productById) : null;
  const set = (patch: Partial<Offer>) => setEditing(e => e ? { ...e, ...patch } : e);

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-2">
        <h3 className="text-lg font-bold text-slate-900">Offers</h3>
        <button onClick={openNew} className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 text-sm font-medium">
          <Plus size={16} /> Create offer
        </button>
      </div>
      <p className="text-sm text-slate-500 mb-6">
        When a cashier scans a product that is in a live offer, the checkout shows the offer with an <strong>Apply</strong> button.
        Nothing is discounted unless they press it.
      </p>

      <div className="space-y-3">
        {sorted.map(o => {
          const status = getOfferStatus(o, today);
          const res = results[o.id];
          const itemCount = o.productIds.length + o.getProductIds.length;
          const missing = [...o.productIds, ...o.getProductIds].filter(id => !productById.has(id)).length;
          return (
            <div key={o.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Tag size={16} className="text-amber-600" />
                    <span className="font-bold text-slate-900">{o.name}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${STATUS_STYLE[status]}`}>{status}</span>
                  </div>
                  <p className="text-sm text-slate-700 mt-1">{describeOffer(o)}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {fmtDate(o.startDate)} → {fmtDate(o.endDate)} · {branchLabel(o)} · {itemCount} item{itemCount === 1 ? '' : 's'}
                    {o.priority !== 0 ? ` · priority ${o.priority}` : ''}
                  </p>
                  {missing > 0 && (
                    <p className="text-xs text-red-600 mt-1">{missing} ticked product{missing > 1 ? 's no longer exist' : ' no longer exists'}.</p>
                  )}
                  {o.description && <p className="text-xs text-slate-400 mt-1">{o.description}</p>}
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  {status !== 'ENDED' && (
                    <button onClick={() => saveOffer({ ...o, isPaused: !o.isPaused })} title={o.isPaused ? 'Resume' : 'Pause'} aria-label={o.isPaused ? 'Resume offer' : 'Pause offer'}
                      className="p-2 text-slate-400 hover:bg-amber-50 hover:text-amber-600 rounded">
                      {o.isPaused ? <Play size={16} /> : <Pause size={16} />}
                    </button>
                  )}
                  <button onClick={() => loadResults(o)} title="Results" aria-label="Show offer results" className="p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600 rounded"><BarChart3 size={16} /></button>
                  <button onClick={() => duplicate(o)} title="Duplicate" aria-label="Duplicate offer" className="p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 rounded"><Copy size={16} /></button>
                  <button onClick={() => openEdit(o)} title="Edit" aria-label="Edit offer" className="p-2 text-slate-400 hover:bg-amber-50 hover:text-amber-600 rounded"><Edit2 size={16} /></button>
                  <button onClick={() => setConfirmDelete(o)} title="Delete" aria-label="Delete offer" className="p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 rounded"><Trash2 size={16} /></button>
                </div>
              </div>
              {res && (
                <div className="mt-3 pt-3 border-t border-slate-100 text-sm">
                  {res === 'loading' && <span className="text-slate-400">Loading results…</span>}
                  {res === 'error' && <span className="text-red-600">Couldn't load results (offline?).</span>}
                  {typeof res === 'object' && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div><p className="text-xs text-slate-500">Bills</p><p className="font-bold">{res.bills}</p></div>
                      <div><p className="text-xs text-slate-500">Discount given</p><p className="font-bold">{fmtCurrency(res.discount)}</p></div>
                      <div><p className="text-xs text-slate-500">Revenue (those bills)</p><p className="font-bold">{fmtCurrency(res.revenue)}</p></div>
                      <div><p className="text-xs text-slate-500">Cost</p><p className="font-bold">{fmtCurrency(res.cost)}</p></div>
                      <div><p className="text-xs text-slate-500">Profit</p><p className={`font-bold ${res.revenue - res.cost < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{fmtCurrency(res.revenue - res.cost)}</p></div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {sorted.length === 0 && (
          <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
            No offers yet. Create one to run a promotion like "Buy 1 Get 1 Free" for a week.
          </div>
        )}
      </div>

      {endedCount > 0 && (
        <button onClick={() => setShowEnded(v => !v)} className="mt-4 text-sm text-slate-500 hover:text-slate-700 underline">
          {showEnded ? 'Hide' : 'Show'} {endedCount} ended offer{endedCount === 1 ? '' : 's'}
        </button>
      )}

      {editing && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center">
              <h4 className="font-bold text-slate-900">{offers.some(o => o.id === editing.id) ? 'Edit offer' : 'Create offer'}</h4>
              <button onClick={() => setEditing(null)} className="p-1.5 hover:bg-slate-100 rounded" aria-label="Close"><X size={18} /></button>
            </div>

            <div className="p-4 overflow-y-auto space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-sm font-bold text-slate-700 mb-1">Name (receipt and website banner headline)</span>
                  <input value={editing.name} onChange={e => set({ name: e.target.value })} placeholder="Denim BOGO"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </label>
                <label className="block">
                  <span className="block text-sm font-bold text-slate-700 mb-1">Note (website banner text, optional)</span>
                  <input value={editing.description} onChange={e => set({ description: e.target.value })} placeholder="December promo"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </label>
              </div>

              <div>
                <span className="block text-sm font-bold text-slate-700 mb-2">Offer type</span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(Object.keys(OFFER_TYPE_LABELS) as OfferType[]).map(t => (
                    <button key={t} type="button" onClick={() => set({ type: t, ...(t === 'PERCENT_OFF' && editing.discountPct === 100 ? { discountPct: 10 } : {}), ...((t === 'BUY_X_GET_Y' || t === 'BUY_A_GET_B') && editing.type === 'PERCENT_OFF' ? { discountPct: 100 } : {}) })}
                      className={`px-2 py-2 rounded-lg border text-xs font-medium ${editing.type === t ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                      {OFFER_TYPE_LABELS[t]}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">{TYPE_HELP[editing.type]}</p>
              </div>

              {(editing.type === 'BUY_X_GET_Y' || editing.type === 'BUY_A_GET_B') && (
                <div className="grid grid-cols-3 gap-3">
                  <NumberField label="Buy" value={editing.buyQty} min={1} onChange={v => set({ buyQty: Math.max(1, Math.floor(v)) })} />
                  <NumberField label="Get" value={editing.getQty} min={1} onChange={v => set({ getQty: Math.max(1, Math.floor(v)) })} />
                  <NumberField label="% off the Get items" value={editing.discountPct} min={1} max={100} onChange={v => set({ discountPct: v })} hint="100 = free" />
                </div>
              )}
              {editing.type === 'PERCENT_OFF' && (
                <NumberField label="Percent off" value={editing.discountPct} min={1} max={100} onChange={v => set({ discountPct: v })} />
              )}
              {editing.type === 'FIXED_OFF' && (
                <NumberField label="Amount off each item (LKR)" value={editing.amount} min={0} onChange={v => set({ amount: v })} />
              )}
              {editing.type === 'BUNDLE_PRICE' && (
                <div className="grid grid-cols-2 gap-3">
                  <NumberField label="Items in bundle" value={editing.bundleQty} min={2} onChange={v => set({ bundleQty: Math.max(2, Math.floor(v)) })} />
                  <NumberField label="Bundle price (LKR)" value={editing.bundlePrice} min={0} onChange={v => set({ bundlePrice: v })} />
                </div>
              )}

              <div>
                <span className="block text-sm font-bold text-slate-700 mb-1">
                  {editing.type === 'BUY_A_GET_B' ? 'Products the customer buys' : 'Products in this offer'}
                </span>
                <p className="text-xs text-slate-500 mb-2">Ticking a product ticks all its sizes and colours. Expand it to untick single variants.</p>
                <ProductVariantPicker products={products} selected={editing.productIds} onChange={ids => set({ productIds: ids })} categories={categories} brands={brands} />
              </div>

              {editing.type === 'BUY_A_GET_B' && (
                <div>
                  <span className="block text-sm font-bold text-slate-700 mb-2">Products the customer gets</span>
                  <ProductVariantPicker products={products} selected={editing.getProductIds} onChange={ids => set({ getProductIds: ids })} categories={categories} brands={brands} />
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-3">
                <div className="flex items-center gap-2 font-bold text-slate-700 text-sm"><Globe size={15} /> Website banner</div>
                <p className="text-xs text-slate-500">
                  On the website's Home page this offer shows its <strong>name</strong> as the headline, its <strong>note</strong> as the words and the
                  <strong> products ticked above</strong> as the picture. Add your own picture or change the button below.
                </p>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={banner.show} onChange={e => setBannerField({ show: e.target.checked })} className="h-4 w-4" />
                  Show this offer on the website Home page
                </label>
                <div className="flex items-center gap-3">
                  <div className="h-16 w-24 flex-none overflow-hidden rounded-md bg-slate-100 grid place-items-center text-[10px] text-slate-400">
                    {banner.imageUrl ? <img src={banner.imageUrl} alt="" className="h-full w-full object-cover" /> : 'Product photos'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input ref={pictureRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={e => void uploadPicture(e.target.files?.[0])} />
                    <button type="button" disabled={bannerBusy !== null} onClick={() => pictureRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                      <Upload size={13} /> {bannerBusy !== null ? `Uploading ${bannerBusy}%` : banner.imageUrl ? 'Replace picture' : 'Upload picture'}
                    </button>
                    {banner.imageUrl && (
                      <button type="button" onClick={() => setBannerField({ imageUrl: null })}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">Remove picture</button>
                    )}
                  </div>
                </div>
                {bannerNote && <p className="text-xs text-red-600">{bannerNote}</p>}
                <label className="block">
                  <span className="block text-xs font-medium text-slate-500 mb-1">Button text</span>
                  <input value={banner.ctaLabel} maxLength={OFFER_CTA_MAX} onChange={e => setBannerField({ ctaLabel: e.target.value })} placeholder="See the offer"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
                </label>
                <p className="text-[11px] text-slate-400">Only offers that run on the website (and are live) appear. The website updates within a minute of saving.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="block text-sm font-bold text-slate-700 mb-1">Starts</span>
                  <input type="date" value={editing.startDate} onChange={e => set({ startDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
                </label>
                <label className="block">
                  <span className="block text-sm font-bold text-slate-700 mb-1">Ends (last day)</span>
                  <input type="date" value={editing.endDate} min={editing.startDate} onChange={e => set({ endDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" />
                </label>
                <NumberField label="Priority" value={editing.priority} onChange={v => set({ priority: Math.floor(v) })} hint="Higher wins if offers overlap" />
              </div>

              <div>
                <span className="block text-sm font-bold text-slate-700 mb-2">Branches</span>
                <div className="flex flex-wrap gap-2">
                  {branches.map(b => {
                    const on = !!editing.branchIds?.includes(b.id);
                    return (
                      <button key={b.id} type="button"
                        onClick={() => {
                          const cur = new Set(editing.branchIds ?? []);
                          if (on) cur.delete(b.id); else cur.add(b.id);
                          set({ branchIds: cur.size ? [...cur] : null });
                        }}
                        className={`px-3 py-1.5 rounded-full border text-xs ${on ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200'}`}>
                        {b.name}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">{editing.branchIds?.length ? 'Only the selected branches.' : 'None selected = every branch.'}</p>
              </div>

              {preview && (
                <div className={`rounded-lg p-3 text-sm border ${preview.profit < 0 ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200'}`}>
                  <div className="flex items-center gap-2 font-bold mb-1">
                    {preview.profit < 0 ? <AlertTriangle size={16} className="text-red-600" /> : <CheckCircle size={16} className="text-emerald-600" />}
                    {preview.profit < 0 ? 'This offer sells below cost' : 'Profit check'}
                  </div>
                  <p className="text-slate-700">
                    Customer pays <strong>{fmtCurrency(preview.pays)}</strong> for {preview.units} item{preview.units > 1 ? 's' : ''}
                    {' '}(≈ {fmtCurrency(preview.perUnit)} each, cost ≈ {fmtCurrency(preview.costPerUnit)} each).
                    {' '}Cost {fmtCurrency(preview.totalCost)} → {preview.profit < 0 ? 'loss' : 'profit'} <strong>{fmtCurrency(Math.abs(preview.profit))}</strong> per deal.
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Based on the average price and cost of the ticked products. Reports count every item's cost, free ones included.</p>
                </div>
              )}

              {formError && <p className="text-sm text-red-600">{formError}</p>}
            </div>

            <div className="p-4 border-t border-slate-100 flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>
              <button onClick={() => void submit()} className="px-5 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800">Save offer</button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete offer?"
          message={`"${confirmDelete.name}" stops applying at checkout. Past sales keep their offer details.`}
          onConfirm={() => { deleteOffer(confirmDelete.id); setConfirmDelete(null); }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
};

const NumberField: React.FC<{ label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; hint?: string }> = ({ label, value, onChange, min, max, hint }) => (
  <label className="block">
    <span className="block text-sm font-bold text-slate-700 mb-1">{label}</span>
    <input type="number" value={Number.isFinite(value) ? value : 0} min={min} max={max}
      onChange={e => onChange(Number(e.target.value) || 0)}
      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500" />
    {hint && <span className="block text-xs text-slate-400 mt-1">{hint}</span>}
  </label>
);

export default OffersManager;
