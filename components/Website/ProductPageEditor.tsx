import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Link2, Plus, Trash2, Upload, X } from 'lucide-react';
import { extractDbErrorMessage } from '../../utils/errors';
import { fmtCurrency } from '../../utils/formatters';
import * as db from '../../services/supabaseService';
import type { WebCategory } from '../../services/db/web';
import { guessKind, isSafeMediaUrl } from '../../web/lib/hero-core';
import {
  MAX_DETAIL_ROWS, PAGE_SECTIONS, mediaProblem, moveMedia, pageProblem, parsePrice, slugify, slugProblem,
  type DetailRow, type PageFields, type PageMedia,
} from '../../web/lib/product-page-core';

// Website → Products → "Edit page" (docs/map/website.md): everything a shopper sees on one product page that the
// POS product rows don't hold. Name, web address, description, website price, "Details and care", photos per
// colour (upload to R2 or paste a link) and the categories it sits in. Stock, colours and sizes still come from
// the POS products ticked "On website".

const input = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-200';
const btn = 'rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50';
const ghost = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50';
const icon = 'rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30';
const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm';

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block text-xs font-medium text-slate-500">
    {label}
    <div className="mt-1 text-sm font-normal text-slate-900">{children}</div>
    {hint && <span className="mt-1 block text-[11px] font-normal text-slate-400">{hint}</span>}
  </label>
);

interface Props {
  groupId: string;
  /** The POS colours of this page's products ("" left out) */
  colours: string[];
  /** Lowest and highest POS price of its products, for the price hint */
  posPrices: { min: number; max: number };
  onClose: () => void;
  onSaved: () => void;
  onError: (m: string) => void;
}

const ProductPageEditor: React.FC<Props> = ({ groupId, colours, posPrices, onClose, onSaved, onError }) => {
  const [fields, setFields] = useState<PageFields | null>(null);
  const [media, setMedia] = useState<PageMedia[]>([]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<WebCategory[]>([]);
  const [webPrice, setWebPrice] = useState('');
  const [comparePrice, setComparePrice] = useState('');
  const [links, setLinks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null); // 'save' | `upload-<colour>`
  const [progress, setProgress] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [savedJson, setSavedJson] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [page, cats] = await Promise.all([db.fetchWebGroupPage(groupId), db.fetchWebCategories().catch(() => [])]);
        if (!live) return;
        setFields(page.fields);
        setMedia(page.media);
        setCategoryIds(page.categoryIds);
        setCategories(cats);
        setWebPrice(page.fields.webPrice === null ? '' : String(page.fields.webPrice));
        setComparePrice(page.fields.compareAtPrice === null ? '' : String(page.fields.compareAtPrice));
        setSavedJson(JSON.stringify({ f: page.fields, m: page.media, c: page.categoryIds }));
      } catch (err) {
        onError(extractDbErrorMessage(err, 'Could not open this product page.'));
        onClose();
      }
    })();
    return () => { live = false; };
  }, [groupId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Colour sections: "All colours" first, then the POS colours, then any colour a stored photo still uses.
  const sections = useMemo(() => {
    const extra = media.map(m => m.color).filter((c): c is string => !!c && !colours.includes(c));
    return [null, ...colours, ...new Set(extra)] as (string | null)[];
  }, [colours, media]);

  if (!fields) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-black/30">
        <div className="rounded-xl bg-white px-6 py-4 text-sm text-slate-500">Opening the page…</div>
      </div>
    );
  }

  const set = <K extends keyof PageFields>(k: K, v: PageFields[K]) => setFields(prev => (prev ? { ...prev, [k]: v } : prev));
  const current = (): PageFields => ({ ...fields, webPrice: parsePrice(webPrice), compareAtPrice: parsePrice(comparePrice) });
  const dirty = JSON.stringify({ f: current(), m: media, c: categoryIds }) !== savedJson;

  const setDetail = (i: number, patch: Partial<DetailRow>) =>
    set('details', fields.details.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const addMedia = (color: string | null, url: string, kind: 'IMAGE' | 'VIDEO') =>
    setMedia(prev => {
      // keep each colour's photos together: insert after the last one of that colour
      const last = prev.map(m => m.color ?? null).lastIndexOf(color);
      const next = prev.slice();
      next.splice(last + 1, 0, { color, kind, url, posterUrl: null, alt: '' });
      return next;
    });

  const addLink = (color: string | null) => {
    const key = color ?? '';
    const url = (links[key] ?? '').trim();
    if (!isSafeMediaUrl(url)) { setNote('Paste a full link that starts with https://'); return; }
    addMedia(color, url, guessKind(url));
    setLinks(prev => ({ ...prev, [key]: '' }));
    setNote(null);
  };

  const pickFiles = (color: string | null) => {
    uploadFor.current = color;
    fileRef.current?.click();
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const color = uploadFor.current;
    setBusy(`upload-${color ?? ''}`);
    setNote(null);
    try {
      for (const file of Array.from(files)) {
        setProgress(0);
        const up = await db.uploadWebMedia(file, 'BOTH', setProgress, 'products');
        addMedia(color, up.url, up.kind);
      }
    } catch (err) {
      setNote(err instanceof Error && err.message ? err.message : 'The upload did not work. You can paste a link instead.');
    } finally {
      setBusy(null);
      setProgress(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async () => {
    const f = current();
    const problem = pageProblem(f) ?? mediaProblem(media);
    if (problem) { setNote(problem); return; }
    setBusy('save');
    setNote(null);
    try {
      await db.saveWebGroupPage(groupId, { fields: f, media, categoryIds });
      const page = await db.fetchWebGroupPage(groupId);
      setFields(page.fields);
      setMedia(page.media);
      setCategoryIds(page.categoryIds);
      setSavedJson(JSON.stringify({ f: page.fields, m: page.media, c: page.categoryIds }));
      const refreshed = await db.refreshStoreCache(['catalog', `product:${page.fields.slug}`]);
      setNote(refreshed ? 'Saved. The website shows it now.' : 'Saved. The website shows it within a few minutes.');
      onSaved();
    } catch (err) {
      setNote(extractDbErrorMessage(err, 'Could not save the page. Check the connection.'));
    } finally {
      setBusy(null);
    }
  };

  const close = () => {
    if (dirty && !window.confirm('Close without saving your changes?')) return;
    onClose();
  };

  const priceHint = posPrices.min === posPrices.max
    ? `Empty = the POS price (${fmtCurrency(posPrices.min)}).`
    : `Empty = each colour/size keeps its POS price (${fmtCurrency(posPrices.min)} to ${fmtCurrency(posPrices.max)}).`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" role="dialog" aria-modal="true" aria-label="Edit product page">
      <div className="flex h-full w-full max-w-3xl flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-slate-900">{fields.title || 'Product page'}</p>
            <p className="truncate text-xs text-slate-400">/products/{fields.slug || '…'}</p>
          </div>
          <button onClick={close} className={icon} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4">
          <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <input type="checkbox" className="mt-0.5" checked={fields.isPublished} onChange={e => set('isPublished', e.target.checked)} />
            <span>
              <span className="font-semibold text-slate-800">Show this page on the website</span>
              <span className="block text-xs text-slate-500">Only the colours and sizes ticked “On website” are sold. Untick to hide the whole page while you set it up.</span>
            </span>
          </label>

          <section className="grid gap-4 sm:grid-cols-2">
            <Field label="Name on the website">
              <input className={input} value={fields.title} maxLength={120} onChange={e => set('title', e.target.value)} />
            </Field>
            <Field label="Web address" hint={slugProblem(fields.slug) ?? `hoardlavish.com/products/${fields.slug}`}>
              <div className="flex gap-2">
                <input className={input} value={fields.slug} onChange={e => set('slug', e.target.value.toLowerCase().replace(/\s+/g, '-'))} />
                <button type="button" className={ghost} onClick={() => set('slug', slugify(fields.title))}>From name</button>
              </div>
            </Field>
            <Field label="Section">
              <select className={input} value={fields.section} onChange={e => set('section', e.target.value as PageFields['section'])}>
                {PAGE_SECTIONS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </Field>
            <Field label="Order in lists" hint="Smaller numbers show first.">
              <input className={input} inputMode="numeric" value={String(fields.sort)} onChange={e => set('sort', Number(e.target.value.replace(/\D/g, '') || 0))} />
            </Field>
            <Field label="Website price (Rs)" hint={priceHint}>
              <input className={input} inputMode="decimal" value={webPrice} onChange={e => setWebPrice(e.target.value)} placeholder="Same as POS" />
            </Field>
            <Field label="Old price, shown crossed out (Rs)" hint="Optional. Must be higher than the price.">
              <input className={input} inputMode="decimal" value={comparePrice} onChange={e => setComparePrice(e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description" hint="A few sentences about the fabric, fit and feel.">
                <textarea className={input} rows={4} maxLength={4000} value={fields.description} onChange={e => set('description', e.target.value)} />
              </Field>
            </div>
          </section>

          <section>
            <p className="text-xs font-medium text-slate-500">Details and care</p>
            <p className="mb-2 text-[11px] text-slate-400">Short rows under the description, like Fabric · 55% linen, 45% cotton.</p>
            <ul className="space-y-2">
              {fields.details.map((r, i) => (
                <li key={i} className="flex gap-2">
                  <input className={`${input} max-w-[160px]`} placeholder="Fabric" value={r.label} maxLength={40} onChange={e => setDetail(i, { label: e.target.value })} />
                  <input className={input} placeholder="55% linen, 45% cotton" value={r.value} maxLength={300} onChange={e => setDetail(i, { value: e.target.value })} />
                  <button type="button" className={icon} aria-label="Remove row" onClick={() => set('details', fields.details.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
            <button
              type="button" className={`${ghost} mt-2`} disabled={fields.details.length >= MAX_DETAIL_ROWS}
              onClick={() => set('details', [...fields.details, { label: '', value: '' }])}
            >
              <Plus size={14} /> Add a row
            </button>
          </section>

          <section>
            <p className="text-xs font-medium text-slate-500">Photos</p>
            <p className="mb-3 text-[11px] text-slate-400">
              Up to 8 photos and one short video per colour. The first photo of a colour is the one shown in lists.
              “All colours” photos show whichever colour is picked. Big photos are made smaller before upload.
            </p>
            <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={e => void onFiles(e.target.files)} />
            <div className="space-y-4">
              {sections.map(color => {
                const key = color ?? '';
                const rows = media.map((m, i) => ({ m, i })).filter(x => (x.m.color ?? null) === color);
                const uploading = busy === `upload-${key}`;
                return (
                  <div key={key || '_all'} className="rounded-lg border border-slate-200 p-3">
                    <p className="mb-2 text-sm font-semibold text-slate-800">{color ?? 'All colours'} <span className="font-normal text-slate-400">· {rows.length}</span></p>
                    {rows.length > 0 && (
                      <ul className="mb-2 space-y-2">
                        {rows.map(({ m, i }, n) => (
                          <li key={m.id ?? `new-${i}`} className="flex items-center gap-3">
                            <div className="h-16 w-12 flex-none overflow-hidden rounded bg-slate-100">
                              {m.kind === 'VIDEO'
                                ? <video src={m.url} muted playsInline preload="metadata" className="h-full w-full object-cover" /> // eslint-disable-line jsx-a11y/media-has-caption
                                : <img src={m.url} alt="" className="h-full w-full object-cover" />}
                            </div>
                            <input
                              className={input} placeholder={m.kind === 'VIDEO' ? 'Video' : 'Describe the photo (for screen readers)'} value={m.alt} maxLength={160}
                              onChange={e => setMedia(prev => prev.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))}
                            />
                            <button type="button" className={icon} disabled={n === 0} aria-label="Move up" onClick={() => setMedia(prev => moveMedia(prev, i, -1))}><ArrowUp size={15} /></button>
                            <button type="button" className={icon} disabled={n === rows.length - 1} aria-label="Move down" onClick={() => setMedia(prev => moveMedia(prev, i, 1))}><ArrowDown size={15} /></button>
                            <button type="button" className={icon} aria-label="Remove photo" onClick={() => setMedia(prev => prev.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className={ghost} disabled={!!busy} onClick={() => pickFiles(color)}>
                        <Upload size={14} /> {uploading ? `Uploading${progress !== null ? ` ${progress}%` : '…'}` : 'Upload'}
                      </button>
                      <div className="flex min-w-[220px] flex-1 gap-2">
                        <input
                          className={input} placeholder="or paste a link (https://…)" value={links[key] ?? ''}
                          onChange={e => setLinks(prev => ({ ...prev, [key]: e.target.value }))}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLink(color); } }}
                        />
                        <button type="button" className={ghost} onClick={() => addLink(color)}><Link2 size={14} /> Add</button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section>
            <p className="text-xs font-medium text-slate-500">Categories</p>
            {categories.length === 0 ? (
              <p className="mt-1 text-xs text-slate-400">No categories yet. Add them in Website → Categories.</p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {categories.map(c => {
                  const on = categoryIds.includes(c.id);
                  return (
                    <label key={c.id} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-600'}`}>
                      <input
                        type="checkbox" className="sr-only" checked={on}
                        onChange={() => setCategoryIds(prev => (on ? prev.filter(id => id !== c.id) : [...prev, c.id]))}
                      />
                      {c.title}{!c.isPublished && ' (hidden)'}
                    </label>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="flex items-center gap-3 border-t border-slate-200 px-5 py-3">
          <p className="min-w-0 flex-1 text-xs text-slate-500" role="status">{note}</p>
          <button type="button" className={ghost} onClick={close}>Close</button>
          <button type="button" className={btn} disabled={!dirty || !!busy} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : 'Save page'}</button>
        </div>
      </div>
    </div>
  );
};

export default ProductPageEditor;
