import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import type { Product } from '../../types';
import { fmtCurrency } from '../../utils/formatters';

// Variants are separate product rows named "<Base> — <Color> / <Size>"
// (components/Inventory/index.tsx). Grouping by the base name lets the admin
// tick "Slim Denim Pant" once and get every size/colour.
const baseName = (p: Product): string => p.name.split(' — ')[0].trim();

interface Group { key: string; name: string; products: Product[]; }

const MAX_GROUPS_SHOWN = 60;

interface Props {
  products: Product[];
  selected: string[];
  onChange: (ids: string[]) => void;
  categories: string[];
  brands: string[];
}

const ProductVariantPicker: React.FC<Props> = ({ products, selected, onChange, categories, brands }) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const p of products) {
      const name = baseName(p);
      const key = `${name.toLowerCase()}|${p.category}|${p.brand}`;
      const g = map.get(key) ?? { key, name, products: [] };
      g.products.push(p);
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [products]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groups.filter(g => {
      const first = g.products[0];
      if (category && first.category !== category) return false;
      if (brand && first.brand !== brand) return false;
      if (!term) return true;
      return g.name.toLowerCase().includes(term) ||
        g.products.some(p => p.sku.toLowerCase().includes(term) || (p.barcode ?? '').toLowerCase().includes(term));
    });
  }, [groups, search, category, brand]);

  const shown = filtered.slice(0, MAX_GROUPS_SHOWN);

  const setGroup = (g: Group, on: boolean) => {
    const ids = new Set(selected);
    g.products.forEach(p => on ? ids.add(p.id) : ids.delete(p.id));
    onChange([...ids]);
  };
  const toggleOne = (id: string) => {
    const ids = new Set(selected);
    if (ids.has(id)) ids.delete(id); else ids.add(id);
    onChange([...ids]);
  };
  const selectAllShown = () => {
    const ids = new Set(selected);
    filtered.forEach(g => g.products.forEach(p => ids.add(p.id)));
    onChange([...ids]);
  };

  // Chips for what is picked, grouped the same way.
  const selectedGroups = useMemo(() => groups
    .map(g => ({ g, count: g.products.filter(p => selectedSet.has(p.id)).length }))
    .filter(x => x.count > 0), [groups, selectedSet]);

  return (
    <div className="border border-slate-200 rounded-lg">
      {selectedGroups.length > 0 && (
        <div className="p-2 border-b border-slate-100 flex flex-wrap gap-1.5">
          {selectedGroups.map(({ g, count }) => (
            <span key={g.key} className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-full pl-2.5 pr-1 py-0.5 text-xs">
              {g.name} <span className="text-amber-600">({count}/{g.products.length})</span>
              <button type="button" onClick={() => setGroup(g, false)} className="p-0.5 hover:bg-amber-100 rounded-full" aria-label={`Remove ${g.name}`}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="p-2 flex flex-col sm:flex-row gap-2 border-b border-slate-100">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name, SKU or barcode"
            className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
        <select value={category} onChange={e => setCategory(e.target.value)} className="px-2 py-2 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="">All categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={brand} onChange={e => setBrand(e.target.value)} className="px-2 py-2 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="">All brands</option>
          {brands.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>

      <div className="flex justify-between items-center px-3 py-1.5 text-xs text-slate-500 bg-slate-50">
        <span>{filtered.length} product{filtered.length === 1 ? '' : 's'}{filtered.length > MAX_GROUPS_SHOWN ? ` — showing ${MAX_GROUPS_SHOWN}, refine the search` : ''}</span>
        {(search || category || brand) && filtered.length > 0 && (
          <button type="button" onClick={selectAllShown} className="text-amber-700 font-medium hover:underline">Tick all matching</button>
        )}
      </div>

      <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
        {shown.map(g => {
          const picked = g.products.filter(p => selectedSet.has(p.id)).length;
          const all = picked === g.products.length;
          const isOpen = expanded[g.key];
          const prices = g.products.map(p => p.price);
          const minP = Math.min(...prices), maxP = Math.max(...prices);
          return (
            <div key={g.key}>
              <div className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={all}
                  ref={el => { if (el) el.indeterminate = picked > 0 && !all; }}
                  onChange={() => setGroup(g, !all)}
                  className="w-4 h-4 accent-amber-600"
                  aria-label={`Select all variants of ${g.name}`}
                />
                <button type="button" onClick={() => setExpanded(e => ({ ...e, [g.key]: !isOpen }))} className="flex-1 flex items-center gap-1.5 text-left min-w-0">
                  {g.products.length > 1 ? (isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : <span className="w-3.5" />}
                  <span className="text-sm text-slate-800 truncate">{g.name}</span>
                  <span className="text-xs text-slate-400 flex-shrink-0">
                    {g.products.length > 1 ? `${g.products.length} variants · ` : ''}
                    {minP === maxP ? fmtCurrency(minP) : `${fmtCurrency(minP)}–${fmtCurrency(maxP)}`}
                  </span>
                </button>
              </div>
              {isOpen && g.products.length > 1 && (
                <div className="pl-10 pb-1">
                  {g.products.map(p => (
                    <label key={p.id} className="flex items-center gap-2 py-1 text-xs text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={selectedSet.has(p.id)} onChange={() => toggleOne(p.id)} className="w-3.5 h-3.5 accent-amber-600" />
                      <span>{[p.color, p.size].filter(Boolean).join(' / ') || p.name}</span>
                      <span className="text-slate-400 font-mono">{p.sku}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {shown.length === 0 && <p className="p-4 text-sm text-slate-400 text-center">No products match.</p>}
      </div>
    </div>
  );
};

export default ProductVariantPicker;
