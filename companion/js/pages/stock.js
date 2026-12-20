/* Stock: what is on the shelf now, per the chosen branch. One row per product (its sizes and
   colours folded in), opened to see each variant and each branch. Read-only. */
import {
  PRODUCTS,
  BRANCHES,
  VIEW,
  META,
  stockOf,
  stockState,
  stockTotals,
  soldSince,
  branchName,
  accentFor,
  ACCENT,
} from '../data.js';
import { money, moneyShort, badge, icon, esc, time, empty } from '../ui.js';
import { state, $, $$, openSheet } from '../core.js';
import { num, int, exportButtons, wireExport, fileBase } from '../export.js';

const FILTERS = [
  { v: 'all', l: 'All' },
  { v: 'low', l: 'Running low' },
  { v: 'out', l: 'Sold out' },
  { v: 'moving', l: 'Sold in 30 days' },
];

/** Products grouped by base name (variants together). */
function groups() {
  const sold = soldSince(30);
  const map = new Map();
  for (const p of PRODUCTS) {
    const key = `${p.category}|${p.base}`;
    let g = map.get(key);
    if (!g) {
      g = { key, name: p.base, category: p.category, brand: p.brand, variants: [], qty: 0, sold: 0, retail: 0, low: 0, out: 0 };
      map.set(key, g);
    }
    const n = stockOf(p);
    const st = stockState(p);
    g.variants.push(p);
    g.qty += n;
    g.retail += n * p.price;
    g.sold += sold.get(p.id) || 0;
    if (st === 'low') g.low++;
    if (st === 'out') g.out++;
  }
  return [...map.values()];
}

const matches = (g, f) =>
  f === 'all' ? true : f === 'low' ? g.low > 0 : f === 'out' ? g.out > 0 : g.sold > 0;

function listHtml() {
  const q = state.stockQuery.trim().toLowerCase();
  const shown = groups()
    .filter(
      (g) =>
        matches(g, state.stockFilter) &&
        (!q ||
          g.name.toLowerCase().includes(q) ||
          g.category.toLowerCase().includes(q) ||
          g.variants.some((p) => (p.sku || '').toLowerCase().includes(q))),
    )
    .sort((a, b) =>
      state.stockFilter === 'moving' ? b.sold - a.sold : a.category.localeCompare(b.category) || a.name.localeCompare(b.name),
    );
  if (!shown.length)
    return empty(
      q ? 'search' : 'box',
      q ? 'No match' : 'Nothing here',
      q ? `No product, category or SKU matches “${q}”.` : 'No products match this filter.',
    );
  return `<div class="list">${shown
    .slice(0, 300)
    .map((g) => {
      const cls = g.qty <= 0 ? 'out' : g.low || g.out ? 'low' : '';
      return `<a class="row" href="#/stock/${encodeURIComponent(g.key)}">
        <span class="row-icon" style="background:${ACCENT[accentFor(g.category)]}22;color:${ACCENT[accentFor(g.category)]}">${icon('box')}</span>
        <span class="row-main"><span class="row-title trunc">${esc(g.name)}</span>
          <span class="row-sub trunc">${esc(g.category)} · ${g.variants.length} variant${g.variants.length === 1 ? '' : 's'}${g.sold ? ` · ${g.sold} sold in 30 days` : ''}${g.out && g.qty > 0 ? ` · ${g.out} sold out` : ''}</span></span>
        <span class="row-end"><span class="stock-qty ${cls}">${g.qty}</span><span class="row-sub">in stock</span></span>
        ${icon('chevR', 'chev')}</a>`;
    })
    .join('')}</div>${shown.length > 300 ? `<p class="muted" style="padding:12px 16px">Showing 300 of ${shown.length}. Search to narrow it down.</p>` : ''}`;
}

export function render() {
  const t = stockTotals();
  const all = groups();
  const count = (f) => all.filter((g) => matches(g, f)).length;
  return `<section class="page">
    <header class="page-head"><div><h1>Stock</h1><p class="sub">${esc(branchName(VIEW.branch))}${META.stockAt ? ` · counted ${time(META.stockAt)}` : ''}</p></div></header>
    <div class="kpis">
      <div class="card kpi"><span class="label">Pieces</span><span class="kpi-value">${t.units}</span><span class="kpi-foot"><span>${t.products} products and variants</span></span></div>
      <div class="card kpi"><span class="label">At selling price</span><span class="kpi-value" title="${money(t.retail)}">${moneyShort(t.retail)}</span><span class="kpi-foot"><span>At cost ${moneyShort(t.cost)}</span></span></div>
      <div class="card kpi"><span class="label">Running low</span><span class="kpi-value">${t.low}</span><span class="kpi-foot"><span>At or under the minimum</span></span></div>
      <div class="card kpi"><span class="label">Sold out</span><span class="kpi-value">${t.out}</span><span class="kpi-foot"><span>Variants with none left</span></span></div>
    </div>
    <label class="field">${icon('search')}<input id="stock-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="Product, category or SKU" value="${esc(state.stockQuery)}" aria-label="Search stock" /></label>
    <div class="chips" id="stock-chips" role="group" aria-label="Filter stock">
      ${FILTERS.map((f) => `<button class="chip" data-f="${f.v}" aria-pressed="${state.stockFilter === f.v}">${f.l}<span class="n num">${count(f.v)}</span></button>`).join('')}
    </div>
    <section class="card flush" id="stock-list">${listHtml()}</section>
    ${exportButtons('stock-export', icon)}
    <div class="note">${icon('info', 'sm')}<span>Stock is changed in the POS (sales, transfers, adjustments). Counts here refresh when you open this page.</span></div>
  </section>`;
}

export function mount(root, ctx) {
  ctx.refreshStock();
  const refresh = () => {
    $('#stock-list', root).innerHTML = listHtml();
  };
  $('#stock-q', root).addEventListener('input', (e) => {
    state.stockQuery = e.target.value;
    refresh();
  });
  $('#stock-chips', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    state.stockFilter = b.dataset.f;
    $$('.chip', root).forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    refresh();
  });
  wireExport(root, 'stock-export', (kind) => {
    const rows = PRODUCTS.slice().sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    const name = fileBase('Stock', branchName(VIEW.branch).replace(/\s+/g, '-'));
    if (kind === 'csv') {
      return {
        name,
        rows: [
          ['Product', 'Variant', 'Category', 'SKU', ...BRANCHES.map((b) => b.name), 'In stock (' + branchName(VIEW.branch) + ')', 'Minimum', 'Price', 'Cost'],
          ...rows.map((p) => [
            p.base,
            p.variant,
            p.category,
            p.sku,
            ...BRANCHES.map((b) => int(p.qty[b.id] || 0)),
            int(stockOf(p)),
            int(p.min),
            num(p.price),
            num(p.cost),
          ]),
        ],
      };
    }
    const t = stockTotals();
    return {
      name,
      doc: {
        title: 'Stock · ' + branchName(VIEW.branch),
        subtitle: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
        blocks: [
          { kv: [['Pieces', String(t.units)], ['At selling price', money(t.retail)], ['Running low', String(t.low)], ['Sold out', String(t.out)]] },
          {
            table: {
              cols: [
                { h: 'Product', w: 34 },
                { h: 'Variant', w: 14 },
                { h: 'Category', w: 16 },
                { h: 'Qty', w: 8, align: 'r' },
                { h: 'Price', w: 12, align: 'r' },
              ],
              rows: rows.map((p) => [p.base, p.variant, p.category, String(stockOf(p)), money(p.price, { decimals: false })]),
            },
          },
        ],
      },
    };
  });
}

/* ───────── product sheet ───────── */
export function openProduct(key, onClose) {
  const g = groups().find((x) => x.key === key);
  if (!g) return openSheet({ title: 'Not found', html: empty('box', 'No such product', 'It may have been removed in the POS.'), onClose });
  const many = BRANCHES.length > 1;
  const rows = g.variants
    .slice()
    .sort((a, b) => a.variant.localeCompare(b.variant, undefined, { numeric: true }))
    .map((p) => {
      const st = stockState(p);
      return `<div class="row">
        <span class="row-main"><span class="row-title">${esc(p.variant || p.name)}</span>
          <span class="row-sub">${esc([p.sku, ...(many ? BRANCHES.map((b) => `${b.name} ${Math.max(0, p.qty[b.id] || 0)}`) : [])].filter(Boolean).join(' · '))}</span></span>
        <span class="row-end"><span class="stock-qty ${st === 'ok' ? '' : st}">${stockOf(p)}</span>
          <span class="row-sub">${st === 'out' ? 'Sold out' : st === 'low' ? `Min ${p.min}` : money(p.price, { decimals: false })}</span></span></div>`;
    })
    .join('');
  const prices = [...new Set(g.variants.map((p) => p.price))];
  const html = `
    <div style="display:flex;flex-wrap:wrap;gap:8px">
      ${badge(g.category, '', 'tag')}
      ${g.brand ? badge(g.brand) : ''}
      ${badge(`${g.qty} in stock`, g.qty ? 'ok' : 'bad', 'box')}
      ${g.sold ? badge(`${g.sold} sold in 30 days`, 'brand') : ''}
    </div>
    <div class="card flush" style="box-shadow:none"><div class="list">${rows}</div></div>
    <dl class="dl" style="margin:0">
      <div><dt>Price</dt><dd>${prices.map((p) => money(p, { decimals: false })).join(' / ')}</dd></div>
      <div><dt>Stock at selling price</dt><dd>${money(g.retail)}</dd></div>
      <div class="meta"><dt>Showing</dt><dd>${esc(branchName(VIEW.branch))}</dd></div>
    </dl>
    <div class="note">${icon('info', 'sm')}<span>Stock is changed in the POS, not here.</span></div>`;
  return openSheet({ title: g.name, html, onClose });
}
