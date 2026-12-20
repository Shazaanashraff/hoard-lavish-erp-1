import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { extractDbErrorMessage } from '../../utils/errors';
import { fmtCurrency } from '../../utils/formatters';
import * as db from '../../services/supabaseService';
import type { WebAddition, WebCoupon, WebPage, WebSettings, WebShippingRate } from '../../types';

const input = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-200';
const btn = 'rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50';
const ghost = 'rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50';

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <section className="rounded-xl border border-slate-200 p-4">
    <h3 className="font-semibold text-slate-900">{title}</h3>
    {hint && <p className="mb-3 mt-0.5 text-xs text-slate-500">{hint}</p>}
    {children}
  </section>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block text-xs font-medium text-slate-500">{label}<div className="mt-1 text-sm font-normal text-slate-900">{children}</div></label>
);

const num = (v: string): number => (v.trim() === '' || Number.isNaN(Number(v)) ? 0 : Number(v));

const SettingsTab: React.FC<{ onError: (m: string) => void }> = ({ onError }) => {
  const { branches } = useStore();
  const [settings, setSettings] = useState<WebSettings | null>(null);
  const [rates, setRates] = useState<WebShippingRate[]>([]);
  const [coupons, setCoupons] = useState<WebCoupon[]>([]);
  const [additions, setAdditions] = useState<WebAddition[]>([]);
  const [pages, setPages] = useState<WebPage[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [rate, setRate] = useState({ name: '', district: '', fee: '', freeOver: '' });
  const [coupon, setCoupon] = useState({ code: '', name: '', type: 'PERCENT' as WebCoupon['type'], value: '', minSpend: '', maxUses: '', isAutomatic: false });
  const [addition, setAddition] = useState({ name: '', type: 'PERCENT' as WebAddition['type'], value: '', method: '' });
  const [pageSlug, setPageSlug] = useState('shipping');

  const load = useCallback(async () => {
    try {
      const [s, r, c, a, p] = await Promise.all([
        db.fetchWebSettings(), db.fetchWebShippingRates(), db.fetchWebCoupons(), db.fetchWebAdditions(), db.fetchWebPages(),
      ]);
      setSettings(s); setRates(r); setCoupons(c); setAdditions(a); setPages(p);
    } catch (err) {
      onError(extractDbErrorMessage(err, 'Could not load the website settings.'));
    }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<void>, reload = true) => {
    setSaving(key);
    try {
      await fn();
      if (reload) await load();
      setSaved(key);
      setTimeout(() => setSaved(s => (s === key ? null : s)), 2000);
      // These change what the store shows: refresh its cache.
      db.forgetStoreLink();
      void db.refreshStoreCache(['catalog']);
    } catch (err) {
      onError(extractDbErrorMessage(err, 'Could not save. Check the connection.'));
    } finally {
      setSaving(null);
    }
  };

  if (!settings) return <p className="p-6 text-center text-sm text-slate-500">Loading…</p>;
  const set = <K extends keyof WebSettings>(k: K, v: WebSettings[K]) => setSettings(prev => (prev ? { ...prev, [k]: v } : prev));
  const page = pages.find(p => p.slug === pageSlug);
  const setPage = (patch: Partial<WebPage>) => setPages(prev => prev.map(p => (p.slug === pageSlug ? { ...p, ...patch } : p)));
  const saveLabel = (k: string) => (saving === k ? 'Saving…' : saved === k ? 'Saved' : 'Save');

  return (
    <div className="max-w-3xl space-y-5 pb-10">
      <Section title="Store" hint="Where web orders ship from and how the store reaches you.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Orders ship from">
            <select className={input} value={settings.fulfilmentBranchId ?? ''} onChange={e => set('fulfilmentBranchId', e.target.value || null)}>
              <option value="">— choose a branch —</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Pick-up branch">
            <select className={input} value={settings.pickupBranchId ?? ''} onChange={e => set('pickupBranchId', e.target.value || null)}>
              <option value="">— choose a branch —</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Hold stock for unpaid online payments (minutes)">
            <input className={input} type="number" min={5} value={settings.reservationMinutes} onChange={e => set('reservationMinutes', Math.max(5, num(e.target.value)))} />
          </Field>
          <Field label="Show “only a few left” at or below">
            <input className={input} type="number" min={0} value={settings.lowStockThreshold} onChange={e => set('lowStockThreshold', num(e.target.value))} />
          </Field>
          <Field label="WhatsApp number"><input className={input} value={settings.whatsappNumber} onChange={e => set('whatsappNumber', e.target.value)} placeholder="94771234567" /></Field>
          <Field label="Support phone"><input className={input} value={settings.supportPhone} onChange={e => set('supportPhone', e.target.value)} /></Field>
          <Field label="Support email"><input className={input} value={settings.supportEmail} onChange={e => set('supportEmail', e.target.value)} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
            <input type="checkbox" checked={settings.pickupEnabled} onChange={e => set('pickupEnabled', e.target.checked)} /> Allow pick-up from the shop
          </label>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Store web address"><input className={input} value={settings.siteUrl} onChange={e => set('siteUrl', e.target.value)} placeholder="https://hoardlavish.com" /></Field>
          <Field label="Store refresh secret (same as REVALIDATE_SECRET on the store)"><input className={input} type="password" autoComplete="off" value={settings.revalidateSecret} onChange={e => set('revalidateSecret', e.target.value)} /></Field>
        </div>
        <div className="mt-3">
          <Field label="Bank transfer instructions (shown to the customer after they order)">
            <textarea className={input} rows={3} value={settings.bankInstructions} onChange={e => set('bankInstructions', e.target.value)} placeholder="Bank, account name, account number, and what to put as the reference." />
          </Field>
        </div>
        <div className="mt-3"><button className={btn} disabled={saving === 'store'} onClick={() => void run('store', () => db.saveWebSettings(settings), false)}>{saveLabel('store')}</button></div>
      </Section>

      <Section title="Delivery charges" hint="The charge for a district. The row with no district is used everywhere else. “Free over” makes delivery free above that order value.">
        <ul className="divide-y divide-slate-100 text-sm">
          {rates.map(r => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-2">
              <span>{r.name} <span className="text-slate-400">· {r.district || 'everywhere else'} · {fmtCurrency(r.fee)}{r.freeOver ? ` · free over ${fmtCurrency(r.freeOver)}` : ''}</span></span>
              <span className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={r.isActive} onChange={e => void run(`rate-${r.id}`, () => db.saveWebShippingRate({ ...r, isActive: e.target.checked }))} /> On</label>
                <button aria-label="Delete" className="text-slate-400 hover:text-red-600" onClick={() => window.confirm(`Delete “${r.name}”?`) && void run(`rate-${r.id}`, () => db.deleteWebShippingRate(r.id))}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
          {rates.length === 0 && <li className="py-2 text-slate-400">No delivery charges yet. Until you add one, delivery shows as free.</li>}
        </ul>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <input className={input} placeholder="Name" value={rate.name} onChange={e => setRate({ ...rate, name: e.target.value })} />
          <input className={input} placeholder="District (blank = rest)" value={rate.district} onChange={e => setRate({ ...rate, district: e.target.value })} />
          <input className={input} placeholder="Charge" inputMode="decimal" value={rate.fee} onChange={e => setRate({ ...rate, fee: e.target.value })} />
          <input className={input} placeholder="Free over" inputMode="decimal" value={rate.freeOver} onChange={e => setRate({ ...rate, freeOver: e.target.value })} />
          <button className={ghost} disabled={!rate.name.trim() || saving === 'rate-new'} onClick={() => void run('rate-new', async () => {
            await db.saveWebShippingRate({ name: rate.name, district: rate.district.trim() || null, fee: num(rate.fee), freeOver: rate.freeOver.trim() ? num(rate.freeOver) : null, isActive: true });
            setRate({ name: '', district: '', fee: '', freeOver: '' });
          })}><Plus size={14} className="mr-1 inline" />Add</button>
        </div>
      </Section>

      <Section title="Coupons and automatic discounts" hint="Customers type a code at checkout. An automatic discount applies on its own. Coupons don't stack with shop offers unless you allow it.">
        <ul className="divide-y divide-slate-100 text-sm">
          {coupons.map(c => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                <b>{c.isAutomatic ? 'Automatic' : c.code}</b> {c.name && <span className="text-slate-500">{c.name}</span>}
                <span className="text-slate-400"> · {c.type === 'PERCENT' ? `${c.value}%` : c.type === 'FIXED' ? fmtCurrency(c.value) : 'free delivery'}{c.minSpend ? ` · min ${fmtCurrency(c.minSpend)}` : ''} · used {c.uses}{c.maxUses ? `/${c.maxUses}` : ''}</span>
              </span>
              <span className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={c.isActive} onChange={e => void run(`coupon-${c.id}`, () => db.saveWebCoupon({ ...c, isActive: e.target.checked }))} /> On</label>
                <button aria-label="Delete" className="text-slate-400 hover:text-red-600" onClick={() => window.confirm(`Delete coupon “${c.code ?? c.name}”?`) && void run(`coupon-${c.id}`, () => db.deleteWebCoupon(c.id))}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
          {coupons.length === 0 && <li className="py-2 text-slate-400">No coupons yet.</li>}
        </ul>
        <div className="mt-3 grid gap-2 sm:grid-cols-6">
          <input className={input} placeholder="Code" disabled={coupon.isAutomatic} value={coupon.code} onChange={e => setCoupon({ ...coupon, code: e.target.value.toUpperCase() })} />
          <input className={input} placeholder="Label" value={coupon.name} onChange={e => setCoupon({ ...coupon, name: e.target.value })} />
          <select className={input} value={coupon.type} onChange={e => setCoupon({ ...coupon, type: e.target.value as WebCoupon['type'] })}>
            <option value="PERCENT">% off</option><option value="FIXED">Rs off</option><option value="FREE_SHIPPING">Free delivery</option>
          </select>
          <input className={input} placeholder="Value" inputMode="decimal" disabled={coupon.type === 'FREE_SHIPPING'} value={coupon.value} onChange={e => setCoupon({ ...coupon, value: e.target.value })} />
          <input className={input} placeholder="Min spend" inputMode="decimal" value={coupon.minSpend} onChange={e => setCoupon({ ...coupon, minSpend: e.target.value })} />
          <input className={input} placeholder="Max uses" inputMode="numeric" value={coupon.maxUses} onChange={e => setCoupon({ ...coupon, maxUses: e.target.value })} />
        </div>
        <div className="mt-2 flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={coupon.isAutomatic} onChange={e => setCoupon({ ...coupon, isAutomatic: e.target.checked })} /> Automatic (no code needed)</label>
          <button className={ghost} disabled={(!coupon.isAutomatic && !coupon.code.trim()) || saving === 'coupon-new'} onClick={() => void run('coupon-new', async () => {
            await db.saveWebCoupon({
              code: coupon.code, name: coupon.name, type: coupon.type, value: coupon.type === 'FREE_SHIPPING' ? 0 : num(coupon.value), minSpend: num(coupon.minSpend),
              maxUses: coupon.maxUses.trim() ? Math.max(1, Math.floor(num(coupon.maxUses))) : null, firstOrderOnly: false, isAutomatic: coupon.isAutomatic,
              allowWithOffers: false, startsAt: null, endsAt: null, isActive: true,
            });
            setCoupon({ code: '', name: '', type: 'PERCENT', value: '', minSpend: '', maxUses: '', isAutomatic: false });
          })}><Plus size={14} className="mr-1 inline" />Add coupon</button>
        </div>
      </Section>

      <Section title="Checkout fees" hint="An extra charge added at checkout, such as a card fee. Leave the payment method blank to charge on every method.">
        <ul className="divide-y divide-slate-100 text-sm">
          {additions.map(a => (
            <li key={a.id} className="flex items-center justify-between gap-2 py-2">
              <span>{a.name} <span className="text-slate-400">· {a.type === 'PERCENT' ? `${a.value}%` : fmtCurrency(a.value)} · {a.paymentMethods?.join(', ') || 'all payment methods'}</span></span>
              <span className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={a.isActive} onChange={e => void run(`add-${a.id}`, () => db.saveWebAddition({ ...a, isActive: e.target.checked }))} /> On</label>
                <button aria-label="Delete" className="text-slate-400 hover:text-red-600" onClick={() => window.confirm(`Delete “${a.name}”?`) && void run(`add-${a.id}`, () => db.deleteWebAddition(a.id))}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
          {additions.length === 0 && <li className="py-2 text-slate-400">No fees. Customers pay only the items and delivery.</li>}
        </ul>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <input className={input} placeholder="Name (e.g. Card fee)" value={addition.name} onChange={e => setAddition({ ...addition, name: e.target.value })} />
          <select className={input} value={addition.type} onChange={e => setAddition({ ...addition, type: e.target.value as WebAddition['type'] })}><option value="PERCENT">%</option><option value="FIXED">Rs</option></select>
          <input className={input} placeholder="Value" inputMode="decimal" value={addition.value} onChange={e => setAddition({ ...addition, value: e.target.value })} />
          <select className={input} value={addition.method} onChange={e => setAddition({ ...addition, method: e.target.value })}>
            <option value="">All methods</option><option value="PayHere">PayHere</option><option value="COD">Cash on delivery</option><option value="Online Transfer">Bank transfer</option>
          </select>
          <button className={ghost} disabled={!addition.name.trim() || num(addition.value) <= 0 || saving === 'add-new'} onClick={() => void run('add-new', async () => {
            await db.saveWebAddition({ name: addition.name, type: addition.type, value: num(addition.value), paymentMethods: addition.method ? [addition.method] : null, isActive: true });
            setAddition({ name: '', type: 'PERCENT', value: '', method: '' });
          })}><Plus size={14} className="mr-1 inline" />Add</button>
        </div>
      </Section>

      <Section title="Pages" hint="The words on the Shipping, Returns, Privacy, Terms, About and Contact pages. Separate paragraphs with a blank line. A page you leave empty shows “coming soon”.">
        <div className="mb-2 flex flex-wrap gap-1">
          {db.WEB_PAGE_SLUGS.map(p => (
            <button key={p.slug} onClick={() => setPageSlug(p.slug)} className={`rounded-full px-3 py-1 text-xs font-medium ${pageSlug === p.slug ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {p.title}{pages.find(x => x.slug === p.slug)?.body ? '' : ' (empty)'}
            </button>
          ))}
        </div>
        {page && (
          <>
            <input className={`${input} mb-2`} value={page.title} onChange={e => setPage({ title: e.target.value })} />
            <textarea className={input} rows={10} value={page.body} onChange={e => setPage({ body: e.target.value })} />
            <div className="mt-2"><button className={btn} disabled={saving === `page-${page.slug}`} onClick={() => void run(`page-${page.slug}`, async () => { await db.saveWebPage(page); db.forgetStoreLink(); void db.refreshStoreCache(['catalog', `page:${page.slug}`]); }, false)}>{saveLabel(`page-${page.slug}`)}</button></div>
          </>
        )}
      </Section>
    </div>
  );
};

export default SettingsTab;
