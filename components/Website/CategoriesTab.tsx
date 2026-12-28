import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { extractDbErrorMessage } from '../../utils/errors';
import * as db from '../../services/supabaseService';
import type { WebCategory } from '../../services/db/web';
import { categoryProblem, slugify, slugProblem, type CategoryFields } from '../../web/lib/product-page-core';

// Website → Categories (docs/map/website.md): the store's category pages (web_collections), like Linen pants or
// Perfumes, and whether each shows in the Products menu. Which products sit in a category is set on each product page
// (Products → Edit page → Categories).

const input = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-200';
const btn = 'rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50';
const ghost = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50';

const EMPTY: CategoryFields = { title: '', slug: '', description: '', imageUrl: null, isPublished: true, showInMenu: true, sort: 0 };

const CategoriesTab: React.FC<{ onError: (m: string) => void }> = ({ onError }) => {
  const [list, setList] = useState<WebCategory[] | null>(null);
  const [edit, setEdit] = useState<CategoryFields | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setList(await db.fetchWebCategories());
    } catch (err) {
      onError(extractDbErrorMessage(err, 'Could not load the categories.'));
      setList([]);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!edit) return;
    const problem = categoryProblem(edit);
    if (problem) { setNote(problem); return; }
    setBusy('save');
    setNote(null);
    try {
      await db.saveWebCategory(edit);
      setEdit(null);
      await load();
      void db.refreshStoreCache(['catalog']);
    } catch (err) {
      setNote(extractDbErrorMessage(err, 'Could not save the category.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (c: WebCategory) => {
    if (!window.confirm(`Delete the “${c.title}” category? Its ${c.products} product${c.products === 1 ? '' : 's'} stay on the website.`)) return;
    setBusy(`del-${c.id}`);
    try {
      await db.deleteWebCategory(c.id);
      await load();
      void db.refreshStoreCache(['catalog']);
    } catch (err) {
      onError(extractDbErrorMessage(err, 'Could not delete the category.'));
    } finally {
      setBusy(null);
    }
  };

  const upload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !edit) return;
    setBusy('upload');
    setNote(null);
    try {
      const up = await db.uploadWebMedia(file, 'IMAGE', undefined, 'categories');
      setEdit(prev => (prev ? { ...prev, imageUrl: up.url } : prev));
    } catch (err) {
      setNote(err instanceof Error && err.message ? err.message : 'The upload did not work. You can paste a link instead.');
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  if (!list) return <p className="text-sm text-slate-400">Loading…</p>;

  return (
    <div className="max-w-3xl space-y-4">
      <p className="text-xs text-slate-500">
        Categories are the groups shoppers browse, like Linen pants, Shirts or Perfumes. Put products in them from
        Products → Edit page. “In the menu” adds the category to the Products menu at the top of the website.
      </p>

      {edit ? (
        <div className="space-y-3 rounded-xl border border-slate-200 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-500">Name
              <input
                className={`${input} mt-1`} value={edit.title} maxLength={60}
                onChange={e => setEdit({ ...edit, title: e.target.value, slug: slugTouched || edit.id ? edit.slug : slugify(e.target.value) })}
              />
            </label>
            <label className="block text-xs font-medium text-slate-500">Web address
              <input
                className={`${input} mt-1`} value={edit.slug}
                onChange={e => { setSlugTouched(true); setEdit({ ...edit, slug: e.target.value.toLowerCase().replace(/\s+/g, '-') }); }}
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-400">{slugProblem(edit.slug) ?? `hoardlavish.com/collections/${edit.slug}`}</span>
            </label>
            <label className="block text-xs font-medium text-slate-500 sm:col-span-2">Short text (optional)
              <textarea className={`${input} mt-1`} rows={2} maxLength={500} value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} />
            </label>
            <div className="sm:col-span-2">
              <p className="text-xs font-medium text-slate-500">Picture (optional)</p>
              <div className="mt-1 flex items-center gap-3">
                {edit.imageUrl && <img src={edit.imageUrl} alt="" className="h-14 w-14 rounded object-cover" />}
                <input className={input} placeholder="https://…" value={edit.imageUrl ?? ''} onChange={e => setEdit({ ...edit, imageUrl: e.target.value.trim() || null })} />
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden onChange={e => void upload(e.target.files)} />
                <button type="button" className={ghost} disabled={!!busy} onClick={() => fileRef.current?.click()}>
                  <Upload size={14} /> {busy === 'upload' ? 'Uploading…' : 'Upload'}
                </button>
              </div>
            </div>
            <label className="block text-xs font-medium text-slate-500">Order
              <input className={`${input} mt-1`} inputMode="numeric" value={String(edit.sort)} onChange={e => setEdit({ ...edit, sort: Number(e.target.value.replace(/\D/g, '') || 0) })} />
              <span className="mt-1 block text-[11px] font-normal text-slate-400">Smaller numbers show first.</span>
            </label>
            <div className="flex flex-col justify-center gap-2 text-sm text-slate-700">
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.isPublished} onChange={e => setEdit({ ...edit, isPublished: e.target.checked })} /> Show on the website</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.showInMenu} onChange={e => setEdit({ ...edit, showInMenu: e.target.checked })} /> In the menu</label>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-xs text-red-600" role="status">{note}</p>
            <button type="button" className={ghost} onClick={() => { setEdit(null); setNote(null); }}>Cancel</button>
            <button type="button" className={btn} disabled={!!busy} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : 'Save category'}</button>
          </div>
        </div>
      ) : (
        <button type="button" className={ghost} onClick={() => { setEdit({ ...EMPTY, sort: list.length }); setSlugTouched(false); setNote(null); }}>
          <Plus size={14} /> Add a category
        </button>
      )}

      {list.length === 0 ? (
        <p className="text-sm text-slate-400">No categories yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {list.map(c => (
            <li key={c.id} className="flex items-center gap-3 px-3 py-2">
              {c.imageUrl ? <img src={c.imageUrl} alt="" className="h-10 w-10 rounded object-cover" /> : <div className="h-10 w-10 rounded bg-slate-100" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800">{c.title}</p>
                <p className="text-xs text-slate-400">
                  {c.products} product{c.products === 1 ? '' : 's'} · {c.isPublished ? (c.showInMenu ? 'On the website and in the menu' : 'On the website, not in the menu') : 'Hidden'}
                </p>
              </div>
              <button type="button" className={ghost} onClick={() => { setEdit({ ...c }); setSlugTouched(true); setNote(null); }}><Pencil size={14} /> Edit</button>
              <button type="button" className={ghost} disabled={busy === `del-${c.id}`} onClick={() => void remove(c)} aria-label={`Delete ${c.title}`}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default CategoriesTab;
