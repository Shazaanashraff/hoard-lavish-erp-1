/* The data layer: reads what the tills have synced to Supabase and gives the pages plain,
   synchronous lookups (bills by day, summaries, stock).
   Money is integer cents end to end (the database holds rupees with 2 decimals); it only
   becomes a string in ui.js. Nothing is invented: zero rows means zero rows.

   Figures follow the POS dashboard (docs/map/dashboard.md):
     net sales = Σ sale totals + Σ exchange differences (an exchange can add or refund money)
     cost      = Σ sale total_cost;  profit = net − cost
   A voided sale is deleted at the till, so it simply isn't here.

   Egress (Supabase Free plan): a full read on open and every 6 hours; every other refresh
   reads only yesterday and today and swaps those days in. Stock is read with the full read
   and again when the Stock page is opened (at most every 5 minutes). */

import { select } from './auth.js';

/* ───────── shared constants ───────── */
export const ACCENT = {
  brick: '#A9781F',
  terracotta: '#CB6D3F',
  ochre: '#C9992B',
  olive: '#6E7B4B',
  plum: '#7B3F4E',
  teal: '#3F6B6B',
};
const ACCENT_NAMES = Object.keys(ACCENT);
const HISTORY_DAYS = 120;
const FULL_EVERY_MS = 6 * 3600 * 1000;
const STOCK_EVERY_MS = 5 * 60 * 1000;

/* ───────── clock ───────── */
export const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export let NOW = new Date();
export let TODAY = dayKey(NOW);

/* ───────── money + small helpers ───────── */
export const cents = (v) => Math.round(Number(v || 0) * 100);
const hash = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export const accentFor = (name) => ACCENT_NAMES[hash(name) % ACCENT_NAMES.length];

/** POS payment method text → our key. Cash+Card is split by the caller. */
export function methodKey(m) {
  switch (String(m || '').toLowerCase()) {
    case 'cash':
      return 'cash';
    case 'card':
      return 'card';
    case 'online transfer':
      return 'transfer';
    case 'payhere':
      return 'payhere';
    case 'mintpay':
      return 'mintpay';
    case 'koko':
      return 'koko';
    case 'cod':
      return 'cod';
    case 'gift card':
      return 'gift';
    default:
      return 'cash';
  }
}

/** The product name without its "— Colour / Size" or "- Size" tail: one row per product, not per variant. */
export function baseName(name) {
  const n = String(name || '').trim();
  if (n.includes('—')) return n.split('—')[0].trim();
  return n.replace(/\s*-\s*(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|4XL|\d{2})\s*$/i, '').trim();
}

/** Split `total` cents over `weights` in proportion, in whole cents, adding up exactly
    (largest remainder, ties to the earlier line). BigInt: no float drift. */
export function allocate(total, weights) {
  const sum = weights.reduce((a, w) => a + Math.max(0, w), 0);
  if (!weights.length) return [];
  if (sum <= 0) {
    // nothing to weigh by: equal shares
    const each = Math.trunc(total / weights.length);
    const out = weights.map(() => each);
    out[0] += total - each * weights.length;
    return out;
  }
  const T = BigInt(total);
  const S = BigInt(sum);
  const parts = weights.map((w, index) => {
    const exact = T * BigInt(Math.max(0, w));
    return { index, whole: exact / S, rem: exact % S };
  });
  const out = parts.map((p) => p.whole);
  let left = T - out.reduce((a, v) => a + v, 0n);
  const order = [...parts].sort((a, b) =>
    a.rem !== b.rem ? (a.rem > b.rem ? -1 : 1) : a.index - b.index,
  );
  const step = left >= 0n ? 1n : -1n;
  for (const p of order) {
    if (left === 0n) break;
    out[p.index] += step;
    left -= step;
  }
  return out.map(Number);
}

/* ───────── live collections (mutated in place, so imports stay valid) ───────── */
export const BRANCHES = [];
export const PRODUCTS = [];
export const EXPENSES = [];
export const SHOP = { name: 'Hoard Lavish', address: '', phone: '', opens: 9, closes: 21, taxRate: 0 };
/** branch: 'all' or a branch id. Chosen in the header; kept in prefs by app.js. */
export const VIEW = { branch: 'all' };
export const META = {
  firstDay: null,
  lastDay: null,
  lastBill: null,
  savedAt: null,
  fullAt: 0,
  stockAt: 0,
  missing: [],
  source: 'live',
};

const dayCache = new Map(); // day → every bill and exchange, all branches, newest first
const sumCache = new Map();
const billIndex = new Map();
const productById = new Map();

export const branchName = (id) =>
  id === 'all' ? 'All branches' : (BRANCHES.find((b) => b.id === id) || {}).name || 'Branch';
const inView = (x) => VIEW.branch === 'all' || x.branch === VIEW.branch;
export function setBranch(id) {
  VIEW.branch = id === 'all' || BRANCHES.some((b) => b.id === id) ? id : 'all';
  sumCache.clear();
  // the PDF header shows the branch being looked at (or the first branch for "all")
  const b = BRANCHES.find((x) => x.id === VIEW.branch) || BRANCHES[0] || {};
  SHOP.address = b.address || '';
  SHOP.phone = b.phone || '';
}

/* ───────── fetching ───────── */
const FIELDS = {
  sales:
    'id,invoice_number,date,subtotal,discount,offer_discount,tax,total_amount,total_cost,payment_method,cash_amount,card_amount,customer_name,branch_id,branch_name,applied_offers,' +
    'sale_items(id,product_id,product_name,quantity,price,cost_price,discount,offer_discount,size,color)',
  exchanges:
    'id,exchange_number,date,original_invoice_number,returned_total,new_total,difference,payment_method,refund_method,settlement_type,customer_name,branch_id,branch_name,description,' +
    'exchange_items(item_type,product_id,product_name,quantity,price,size,color,line_effective_total)',
  expenses: 'id,description,amount,category,date,branch_id,branch_name,payment_method',
  products: 'id,name,category,brand,price,cost_price,min_stock_level,sku,size,color',
};
const since = (days) => {
  const d = addDays(new Date(), -days);
  d.setHours(0, 0, 0, 0);
  return encodeURIComponent(d.toISOString());
};
const datedQueries = (from) => ({
  sales: `sales?select=${FIELDS.sales}&date=gte.${from}&order=date.desc,id`,
  exchanges: `exchanges?select=${FIELDS.exchanges}&date=gte.${from}&order=date.desc,id`,
  expenses: `expenses?select=${FIELDS.expenses}&date=gte.${from}&order=date.desc,id`,
});
const stockQueries = () => ({
  products: `products?select=${FIELDS.products}&order=name`,
  stock: 'product_branch_stock?select=product_id,branch_id,quantity',
});

async function run(q, required) {
  const keys = Object.keys(q);
  const results = await Promise.allSettled(keys.map((k) => select(q[k])));
  const out = { missing: [] };
  results.forEach((r, i) => {
    const k = keys[i];
    if (r.status === 'fulfilled') out[k] = r.value;
    else if (required.includes(k)) throw r.reason;
    else {
      out[k] = [];
      out.missing.push(k);
    }
  });
  return out;
}

/** What to read now. `prev` is the raw data already on the phone (or null). */
export function plan(prev, { manual = false, wantStock = false } = {}) {
  if (!prev || manual || Date.now() - (prev.fullAt || 0) > FULL_EVERY_MS) return 'full';
  if (wantStock && Date.now() - (prev.stockAt || 0) > STOCK_EVERY_MS) return 'recent+stock';
  return 'recent';
}

/** Reads from Supabase and returns the new raw data (merged into `prev` for a partial read). */
export async function fetchRaw(prev, mode = 'full') {
  if (mode === 'full') {
    const raw = await run(
      {
        ...datedQueries(since(HISTORY_DAYS)),
        ...stockQueries(),
        branches: 'branches?select=id,name,address,phone&order=created_at',
        settings: 'app_settings?select=store_name,tax_rate&limit=1',
      },
      ['sales'],
    );
    raw.fullAt = Date.now();
    raw.stockAt = Date.now();
    return raw;
  }
  // partial: yesterday + today replace the same days in what we hold
  const cutoffDate = addDays(new Date(), -1);
  cutoffDate.setHours(0, 0, 0, 0);
  const cutoff = cutoffDate.getTime();
  const fresh = await run(
    { ...datedQueries(encodeURIComponent(cutoffDate.toISOString())), ...(mode === 'recent+stock' ? stockQueries() : {}) },
    ['sales'],
  );
  const keepOld = (rows) => (rows || []).filter((r) => new Date(r.date).getTime() < cutoff);
  const raw = {
    ...prev,
    sales: [...fresh.sales, ...keepOld(prev.sales)],
    exchanges: [...(fresh.exchanges || []), ...keepOld(prev.exchanges)],
    expenses: [...(fresh.expenses || []), ...keepOld(prev.expenses)],
    missing: [...new Set([...(prev.missing || []).filter((k) => !(k in fresh)), ...fresh.missing])],
  };
  if (mode === 'recent+stock') {
    raw.products = fresh.products;
    raw.stock = fresh.stock;
    raw.stockAt = Date.now();
  }
  return raw;
}

/* ───────── building the model ───────── */
function saleBill(s) {
  const items = s.sale_items || [];
  const total = cents(s.total_amount);
  // what each line earned before the bill-level discount: list − manual (per unit) − offer
  const weights = items.map(
    (i) => cents(i.price) * i.quantity - cents(i.discount) * i.quantity - cents(i.offer_discount),
  );
  const nets = allocate(total, weights);
  const lines = items.map((i, k) => {
    const p = productById.get(i.product_id);
    return {
      id: i.id,
      pid: i.product_id,
      name: i.product_name || (p && p.name) || 'Item',
      base: baseName(i.product_name || (p && p.name)),
      variant: [i.color, i.size].filter(Boolean).join(' / '),
      cat: (p && p.category) || 'Uncategorised',
      qty: i.quantity,
      unit: cents(i.price),
      lineDiscount: cents(i.discount) * i.quantity,
      offer: cents(i.offer_discount),
      gross: cents(i.price) * i.quantity,
      net: nets[k],
      cost: cents(i.cost_price) * i.quantity,
    };
  });
  let payments;
  if (s.payment_method === 'Cash+Card') {
    const cash = cents(s.cash_amount);
    const card = cents(s.card_amount);
    payments =
      cash + card === total
        ? [
            { method: 'cash', amount: cash },
            { method: 'card', amount: card },
          ]
        : [
            { method: 'cash', amount: total - card },
            { method: 'card', amount: card },
          ];
  } else payments = [{ method: methodKey(s.payment_method), amount: total }];
  const offers = Array.isArray(s.applied_offers)
    ? s.applied_offers.map((o) => (o && (o.name || o.offerName || o.title)) || '').filter(Boolean)
    : [];
  return {
    kind: 'sale',
    id: s.id,
    no: s.invoice_number,
    at: new Date(s.date).getTime(),
    branch: s.branch_id,
    branchName: s.branch_name || '',
    customer: s.customer_name || '',
    lines,
    subtotal: cents(s.subtotal),
    discount: cents(s.discount),
    offer: cents(s.offer_discount),
    offers,
    tax: cents(s.tax),
    total,
    cost: cents(s.total_cost),
    methodText: s.payment_method,
    payments,
  };
}

function exchangeBill(e) {
  const diff = cents(e.difference);
  const items = e.exchange_items || [];
  const toLine = (i) => ({
    pid: i.product_id,
    name: i.product_name || 'Item',
    variant: [i.color, i.size].filter(Boolean).join(' / '),
    qty: i.quantity,
    unit: cents(i.price),
    total: i.line_effective_total != null ? cents(i.line_effective_total) : cents(i.price) * i.quantity,
  });
  const method = diff >= 0 ? e.payment_method : e.refund_method || e.payment_method;
  return {
    kind: 'exchange',
    id: e.id,
    no: e.exchange_number,
    at: new Date(e.date).getTime(),
    branch: e.branch_id,
    branchName: e.branch_name || '',
    customer: e.customer_name || '',
    original: e.original_invoice_number || '',
    settlement: e.settlement_type || '',
    note: e.description || '',
    returned: items.filter((i) => i.item_type === 'RETURN').map(toLine),
    added: items.filter((i) => i.item_type === 'NEW').map(toLine),
    returnedTotal: cents(e.returned_total),
    newTotal: cents(e.new_total),
    total: diff,
    payments: diff ? [{ method: methodKey(method), amount: diff }] : [],
    methodText: method || '',
  };
}

export function applyRaw(raw, savedAt = Date.now()) {
  NOW = new Date();
  TODAY = dayKey(NOW);
  dayCache.clear();
  sumCache.clear();
  billIndex.clear();
  productById.clear();
  for (const arr of [BRANCHES, PRODUCTS, EXPENSES]) arr.length = 0;

  const st = (raw.settings || [])[0] || {};
  SHOP.name = (st.store_name || '').trim() || 'Hoard Lavish';
  SHOP.taxRate = Number(st.tax_rate) || 0;

  for (const b of raw.branches || [])
    BRANCHES.push({ id: b.id, name: b.name, address: b.address || '', phone: b.phone || '' });
  setBranch(VIEW.branch);

  const qty = new Map();
  for (const r of raw.stock || []) {
    if (!qty.has(r.product_id)) qty.set(r.product_id, {});
    qty.get(r.product_id)[r.branch_id] = r.quantity;
  }
  for (const p of raw.products || []) {
    const prod = {
      id: p.id,
      name: p.name,
      base: baseName(p.name),
      variant: [p.color, p.size].filter(Boolean).join(' / '),
      category: p.category || 'Uncategorised',
      brand: p.brand || '',
      sku: p.sku || '',
      price: cents(p.price),
      cost: cents(p.cost_price),
      min: Number(p.min_stock_level) || 0,
      qty: qty.get(p.id) || {},
    };
    PRODUCTS.push(prod);
    productById.set(p.id, prod);
  }

  let minHour = 24;
  let maxHour = -1;
  const add = (b) => {
    const k = dayKey(new Date(b.at));
    b.date = k;
    if (!dayCache.has(k)) dayCache.set(k, []);
    dayCache.get(k).push(b);
    billIndex.set(b.no, b);
    const h = new Date(b.at).getHours();
    minHour = Math.min(minHour, h);
    maxHour = Math.max(maxHour, h);
  };
  for (const s of raw.sales || []) add(saleBill(s));
  for (const e of raw.exchanges || []) add(exchangeBill(e));
  for (const list of dayCache.values()) list.sort((a, b) => b.at - a.at);

  const days = [...dayCache.keys()].sort();
  META.firstDay = days[0] || null;
  META.lastDay = days[days.length - 1] || null;
  META.lastBill = null;
  for (let i = days.length - 1; i >= 0 && !META.lastBill; i--)
    META.lastBill = dayCache.get(days[i]).find((b) => b.kind === 'sale') || null;
  SHOP.opens = Math.min(9, maxHour < 0 ? 9 : minHour);
  SHOP.closes = Math.max(21, maxHour);

  for (const e of raw.expenses || [])
    EXPENSES.push({
      id: e.id,
      date: dayKey(new Date(e.date)),
      branch: e.branch_id,
      cat: (e.category || '').trim() || 'Other',
      text: e.description || '',
      amount: cents(e.amount),
      method: methodKey(e.payment_method),
    });

  META.savedAt = savedAt;
  META.fullAt = raw.fullAt || 0;
  META.stockAt = raw.stockAt || 0;
  META.missing = raw.missing || [];
}

/* ───────── bills & summaries (respect the chosen branch) ───────── */
export const billsFor = (key) => (dayCache.get(key) || []).filter(inView);
export const findBill = (no) => billIndex.get(no) || null;
export const recentBills = (n) => {
  const days = [...dayCache.keys()].sort().reverse();
  const out = [];
  for (const d of days) {
    out.push(...billsFor(d));
    if (out.length >= n) break;
  }
  return out.slice(0, n);
};
export const defaultDay = () => (billsFor(TODAY).length ? TODAY : META.lastDay || TODAY);

const emptyMethods = () => ({
  cash: 0,
  card: 0,
  transfer: 0,
  payhere: 0,
  mintpay: 0,
  koko: 0,
  cod: 0,
  gift: 0,
});

export function summarise(list) {
  const sales = list.filter((b) => b.kind === 'sale');
  const ex = list.filter((b) => b.kind === 'exchange');
  const gross = sales.reduce((a, b) => a + b.subtotal, 0);
  const discounts = sales.reduce((a, b) => a + b.discount, 0);
  const offers = sales.reduce((a, b) => a + b.offer, 0);
  const salesNet = sales.reduce((a, b) => a + b.total, 0);
  const exchangeNet = ex.reduce((a, b) => a + b.total, 0);
  const net = salesNet + exchangeNet;
  const cost = sales.reduce((a, b) => a + b.cost, 0);
  const byMethod = emptyMethods();
  const byHour = new Array(24).fill(0);
  const byCat = {};
  const byProduct = {};
  const byBranch = {};
  let items = 0;
  for (const b of list) {
    for (const p of b.payments) byMethod[p.method] = (byMethod[p.method] || 0) + p.amount;
    byHour[new Date(b.at).getHours()] += b.total;
    byBranch[b.branch] = (byBranch[b.branch] || 0) + b.total;
    if (b.kind !== 'sale') continue;
    for (const l of b.lines) {
      items += l.qty;
      byCat[l.cat] = (byCat[l.cat] || 0) + l.net;
      const e = (byProduct[l.base] = byProduct[l.base] || { name: l.base, cat: l.cat, qty: 0, total: 0 });
      e.qty += l.qty;
      e.total += l.net;
    }
  }
  return {
    orders: sales.length,
    exchanges: ex.length,
    discountCount: sales.filter((b) => b.discount > 0).length,
    offerCount: sales.filter((b) => b.offer > 0).length,
    gross,
    discounts,
    offers,
    salesNet,
    exchangeNet,
    net,
    cost,
    profit: net - cost,
    items,
    tax: sales.reduce((a, b) => a + b.tax, 0),
    avg: sales.length ? Math.round(salesNet / sales.length) : 0,
    byMethod,
    byHour,
    byCat,
    byProduct,
    byBranch,
  };
}

export function daySummary(key) {
  const k = `${VIEW.branch}|${key}`;
  if (!sumCache.has(k)) sumCache.set(k, summarise(billsFor(key)));
  return sumCache.get(k);
}
export function rangeKeys(endKey, days) {
  const end = new Date(endKey + 'T12:00:00');
  return Array.from({ length: days }, (_, i) => dayKey(addDays(end, -(days - 1 - i))));
}

/** One month of the calendar, Monday first (pure: no clock, no DOM). */
export function monthGrid(year, month, { first, last, net, orders }) {
  const days = new Date(year, month + 1, 0).getDate();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const key = (d) => `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const cells = Array.from({ length: lead }, () => null);
  let best = 0;
  let total = 0;
  let open = 0;
  for (let d = 1; d <= days; d++) {
    const k = key(d);
    const n = net(k);
    const o = orders(k);
    if (o > 0) {
      best = Math.max(best, n);
      total += n;
      open++;
    }
    cells.push({ key: k, day: d, inRange: (!first || k >= first) && (!last || k <= last), net: n, orders: o, level: 0 });
  }
  for (const c of cells)
    if (c && c.orders > 0)
      c.level = best > 0 ? Math.min(4, 1 + Math.floor((Math.max(0, c.net) * 4) / (best + 1))) : 1;
  return { year, month, cells, total, open };
}
/** Every date from `a` to `b`, both included, oldest first (either order; capped at a year). */
export function dateRange(a, b) {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const out = [];
  for (let d = new Date(from + 'T12:00:00'); out.length < 366; d = addDays(d, 1)) {
    const k = dayKey(d);
    if (k > to) break;
    out.push(k);
  }
  return out;
}
/** Moves a picked range one whole window earlier (-1) or later (1), keeping its length. */
export function shiftRange(from, to, dir, { first, last }) {
  const n = dateRange(from, to).length;
  const step = (k, by) => dayKey(addDays(new Date(k + 'T12:00:00'), by));
  let f = step(from, dir * n);
  let t = step(to, dir * n);
  if (last && t > last) {
    t = last;
    f = step(t, -(n - 1));
  }
  if (first && f < first) {
    f = first;
    t = step(f, n - 1);
    if (last && t > last) t = last;
  }
  return { from: f, to: t };
}

/** What sold over the given dates, by category then product (variants together). Each line's
    net is its share of its bill's total, so the items add up to the sales total; exchanges are
    added at the bottom so the whole ties to net sales. */
export function itemsSold(keys) {
  const list = keys.flatMap(billsFor);
  const groups = new Map();
  for (const b of list) {
    if (b.kind !== 'sale') continue;
    for (const l of b.lines) {
      let g = groups.get(l.cat);
      if (!g) {
        g = { name: l.cat, accent: accentFor(l.cat), items: new Map() };
        groups.set(l.cat, g);
      }
      let it = g.items.get(l.base);
      if (!it) {
        it = { name: l.base, qty: 0, gross: 0, net: 0 };
        g.items.set(l.base, it);
      }
      it.qty += l.qty;
      it.gross += l.gross;
      it.net += l.net;
    }
  }
  const out = [...groups.values()]
    .map((g) => {
      const items = [...g.items.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
      return {
        name: g.name,
        accent: g.accent,
        items,
        qty: items.reduce((a, i) => a + i.qty, 0),
        gross: items.reduce((a, i) => a + i.gross, 0),
        net: items.reduce((a, i) => a + i.net, 0),
      };
    })
    .sort((a, b) => b.net - a.net);
  const s = summarise(list);
  return { groups: out, salesNet: s.salesNet, exchangeNet: s.exchangeNet, net: s.net };
}

/** Expenses dated in the given days, for the chosen branch: total and by category. */
export function expenseSummary(keys) {
  const set = new Set(keys);
  const rows = EXPENSES.filter((e) => set.has(e.date) && inView(e));
  const byCat = new Map();
  for (const e of rows) byCat.set(e.cat, (byCat.get(e.cat) || 0) + e.amount);
  return {
    rows,
    total: rows.reduce((a, e) => a + e.amount, 0),
    cash: rows.filter((e) => e.method === 'cash').reduce((a, e) => a + e.amount, 0),
    byCat: [...byCat].map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v),
  };
}

/** weekday × hour net sales over the last 28 days (9 am to 10 pm) */
export function heatmap() {
  const grid = Array.from({ length: 7 }, () => new Array(14).fill(0));
  for (const key of rangeKeys(TODAY, 28)) {
    const d = new Date(key + 'T12:00:00').getDay();
    daySummary(key).byHour.forEach((v, h) => {
      if (h >= 9 && h <= 22) grid[d][h - 9] += Math.max(0, v);
    });
  }
  return { grid, max: Math.max(0, ...grid.flat()) };
}

/* ───────── stock ───────── */
export const stockOf = (p) =>
  VIEW.branch === 'all'
    ? Object.values(p.qty).reduce((a, n) => a + Math.max(0, n), 0)
    : Math.max(0, p.qty[VIEW.branch] || 0);
export const stockState = (p) => {
  const n = stockOf(p);
  return n <= 0 ? 'out' : n <= p.min ? 'low' : 'ok';
};
/** Units sold per product id over the last `days` days (for the chosen branch). */
export function soldSince(days) {
  const out = new Map();
  for (const key of rangeKeys(TODAY, days))
    for (const b of billsFor(key))
      if (b.kind === 'sale') for (const l of b.lines) out.set(l.pid, (out.get(l.pid) || 0) + l.qty);
  return out;
}
export function stockTotals() {
  let units = 0;
  let cost = 0;
  let retail = 0;
  let low = 0;
  let out = 0;
  for (const p of PRODUCTS) {
    const n = stockOf(p);
    units += n;
    cost += n * p.cost;
    retail += n * p.price;
    const s = stockState(p);
    if (s === 'low') low++;
    if (s === 'out') out++;
  }
  return { units, cost, retail, low, out, products: PRODUCTS.length };
}
