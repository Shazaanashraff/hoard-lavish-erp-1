import {
  NOW,
  TODAY,
  ACCENT,
  accentFor,
  addDays,
  dayKey,
  billsFor,
  recentBills,
  META,
  daySummary,
  summarise,
  SHOP,
  BRANCHES,
  VIEW,
  stockTotals,
} from '../data.js';
import {
  money,
  moneyBig,
  pct,
  deltaPct,
  delta,
  badge,
  icon,
  esc,
  barChart,
  hourLabel,
  time,
  dow,
  METHOD,
  METHODS,
} from '../ui.js';
import { registerChart, wireCharts, prefs } from '../core.js';
import { installCard } from './settings.js';

/** One row in a bill list: a sale or an exchange. Shared with the Sales page.
    What was sold leads; the bill number and time sit quietly below, and offers, discounts and
    exchanges are one small word at the end of that line. The word never wraps: on a narrow phone
    the bill number shortens instead, so every row stays two lines. */
export function billRow(b, { withDate = false } = {}) {
  const when = `${withDate ? new Date(b.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' : ''}${time(b.at)}`;
  const meta = (tag, cls = 'gold') =>
    `<span class="bill-meta"><span class="trunc">${esc(b.no)} · ${when}</span>${tag ? `<span class="bill-tag ${cls}"> · ${tag}</span>` : ''}</span>`;
  if (b.kind === 'exchange') {
    const back = b.returned.map((l) => l.name).join(', ');
    const took = b.added.map((l) => l.name).join(', ');
    const what = [back && `Returned ${back}`, took && `took ${took}`].filter(Boolean).join(', ') || 'Exchange';
    return `<a class="row bill" href="#/sales/${encodeURIComponent(b.no)}">
      <span class="row-main"><span class="bill-items trunc">${esc(what)}</span>${meta('Exchange', 'ink')}</span>
      <span class="row-end"><span class="row-amt">${money(b.total, { decimals: false, sign: true })}</span>
        <span class="row-sub">${b.total ? esc(METHOD[b.payments[0].method].label) : 'Even swap'}</span></span></a>`;
  }
  const names = b.lines.map((l) => `${l.name}${l.qty > 1 ? ' ×' + l.qty : ''}`).join(', ');
  const pay = b.payments.length > 1 ? 'Cash + card' : METHOD[b.payments[0].method].label;
  const tag = [b.offer ? 'Offer' : '', b.discount ? 'Discount' : ''].filter(Boolean).join(' · ');
  return `<a class="row bill" href="#/sales/${encodeURIComponent(b.no)}">
    <span class="row-main"><span class="bill-items trunc">${esc(names || 'Sale')}</span>${meta(tag)}${b.customer ? `<span class="bill-cust trunc">${esc(b.customer)}</span>` : ''}</span>
    <span class="row-end"><span class="row-amt">${money(b.total, { decimals: false })}</span>
      <span class="row-sub">${esc(pay)}</span></span></a>`;
}

export function payCard(s, note = true) {
  const pay = s.byMethod;
  const shown = METHODS.filter((m) => pay[m]);
  const list = shown.length ? shown : ['cash', 'card'];
  const total = list.reduce((a, m) => a + Math.max(0, pay[m]), 0);
  return `<div class="stack" role="img" aria-label="Payment split">${list
    .map((m) => `<i style="flex:${Math.max(1, pay[m])};background:${METHOD[m].color}"></i>`)
    .join('')}</div>
    <div class="legend">${list
      .map(
        (m) => `<div class="leg"><span class="sw" style="background:${METHOD[m].color}"></span>
        <div class="leg-main">${METHOD[m].label}<small>${METHOD[m].sub}</small></div>
        <div class="leg-amt num">${money(pay[m], { decimals: false })}<small>${pct(Math.max(0, pay[m]), total)}%</small></div></div>`,
      )
      .join('')}</div>
    ${note ? `<div class="note">${icon('info', 'sm')}<span>Exchanges are included: money a customer paid on top, or got back, lands on how it was paid.</span></div>` : ''}`;
}

export function render() {
  const s = daySummary(TODAY);

  // same weekday last week, cut off at the same time of day: a fair comparison
  const lastWeek = dayKey(addDays(NOW, -7));
  const cutoff = NOW.getHours() * 60 + NOW.getMinutes();
  const lw = summarise(
    billsFor(lastWeek).filter((b) => {
      const d = new Date(b.at);
      return d.getHours() * 60 + d.getMinutes() <= cutoff;
    }),
  );

  const hours = Array.from({ length: SHOP.closes - SHOP.opens + 1 }, (_, k) => SHOP.opens + k);
  const items = hours.map((h) => ({ v: Math.max(0, s.byHour[h]), axis: hourLabel(h), now: h === NOW.getHours(), h }));
  let best = items[0];
  for (const it of items) if (it.v > best.v) best = it;
  const hl = (h) => hourLabel(h).replace('a', ' am').replace('p', ' pm');
  registerChart(
    'hero-chart',
    items,
    (it) => `<span>${hl(it.h)}</span><b>${it.v ? money(it.v, { decimals: false }) : 'Nothing yet'}</b>`,
    best.v
      ? `<span>Busiest so far · ${hl(best.h)}</span><b>${money(best.v, { decimals: false })}</b>`
      : '<span>No sales yet today</span><b></b>',
  );

  const top = Object.values(s.byProduct)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);
  const topMax = top[0] ? top[0].qty : 1;
  const topRows = top
    .map(
      (p, i) => `<div><div class="hbar-top"><span style="display:flex;align-items:center;min-width:0"><span class="rank">${i + 1}</span><span class="trunc">${esc(p.name)}</span></span><b>${p.qty} sold</b></div>
        <div class="hbar-track"><i style="--v:${pct(p.qty, topMax)}%;--c:${ACCENT[accentFor(p.cat)]}"></i></div></div>`,
    )
    .join('');

  // per-branch split, only when looking at all branches and there is more than one
  const branchRows =
    VIEW.branch === 'all' && BRANCHES.length > 1
      ? (() => {
          const tot = BRANCHES.reduce((a, b) => a + Math.max(0, s.byBranch[b.id] || 0), 0);
          return `<section class="card"><div class="card-head"><h2 class="h-panel">By branch</h2></div><div class="hbars">${BRANCHES.map(
            (b) => `<div><div class="hbar-top"><span>${esc(b.name)}</span><b>${money(s.byBranch[b.id] || 0, { decimals: false })}</b></div>
              <div class="hbar-track"><i style="--v:${pct(Math.max(0, s.byBranch[b.id] || 0), tot)}%"></i></div></div>`,
          ).join('')}</div></section>`;
        })()
      : '';

  const st = stockTotals();
  const stockCard = `<a class="card" href="#/stock" style="display:grid;gap:12px;align-content:start">
      <div class="card-head" style="margin:0"><h2 class="h-panel">Stock</h2><span class="link">Open ${icon('chevR', 'sm')}</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${badge(`${st.units} pieces`, '', 'box')}${st.out ? badge(`${st.out} sold out`, 'bad', 'alert') : badge('Nothing sold out', 'ok', 'check')}${st.low ? badge(`${st.low} running low`, 'warn') : ''}</div>
      <div class="muted" style="font-size:13px;line-height:18px">Worth ${money(st.retail, { decimals: false })} at selling price.</div>
    </a>`;

  const recentRows = recentBills(5)
    .map((b) => billRow(b, { withDate: b.date !== TODAY }))
    .join('');

  const d = (c, p) => (p ? delta(deltaPct(c, p)) : '');
  const vs = (p) => (p ? `<span>vs last ${dow(NOW)}</span>` : '<span>No sales this time last week</span>');
  const last = META.lastBill;

  return `<section class="page">
    <header class="page-head">
      <div><h1>Today</h1><p class="sub">${NOW.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
    </header>

    <div class="hero">
      <span class="label">Net sales so far</span>
      <div class="hero-total" aria-label="${money(s.net)}" data-cents="${s.net}">${moneyBig(s.net)}</div>
      <div class="hero-meta">
        ${
          !s.orders && !s.exchanges
            ? last
              ? `<span>No sales yet today. Last sale ${esc(last.no)} · ${new Date(last.at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(last.at)}</span>`
              : '<span>No sales have reached the database yet</span>'
            : lw.net
              ? `${delta(deltaPct(s.net, lw.net), '', true)}<span>vs last ${dow(NOW)} by ${time(NOW.getTime())} · ${money(lw.net, { decimals: false })}</span>`
              : `<span>No sales this time last ${dow(NOW)}</span>`
        }
      </div>
      <div class="chart-readout" data-readout="hero-chart"></div>
      ${barChart('hero-chart', items, { axisEvery: 3 })}
    </div>

    <div class="kpis">
      <div class="card kpi"><span class="label">Bills</span><span class="kpi-value">${s.orders}</span><span class="kpi-foot">${d(s.orders, lw.orders)}${vs(lw.orders)}</span></div>
      <div class="card kpi"><span class="label">Avg bill</span><span class="kpi-value">${money(s.avg, { decimals: false })}</span><span class="kpi-foot">${d(s.avg, lw.avg)}${vs(lw.avg)}</span></div>
      <div class="card kpi"><span class="label">Pieces sold</span><span class="kpi-value">${s.items}</span><span class="kpi-foot">${s.exchanges ? `${s.exchanges} exchange${s.exchanges === 1 ? '' : 's'}` : 'No exchanges'}</span></div>
      <div class="card kpi"><span class="label">Gross profit</span><span class="kpi-value">${money(s.profit, { decimals: false })}</span><span class="kpi-foot">${s.net > 0 ? `${pct(s.profit, s.net)}% of net sales` : 'Net sales less cost'}</span></div>
    </div>

    ${prefs.installDismissed ? '' : installCard({ compact: true })}

    <div class="two">
      <section class="card">
        <div class="card-head"><h2 class="h-panel">How they paid</h2></div>
        ${payCard(s)}
      </section>

      <section class="card">
        <div class="card-head"><h2 class="h-panel">Discounts &amp; offers</h2></div>
        <dl class="dl" style="margin:0">
          <div><dt>Discounts given <span class="muted">(${s.discountCount} bills)</span></dt><dd>${money(-s.discounts)}</dd></div>
          <div class="gold"><dt>Offer savings <span class="muted">(${s.offerCount} bills)</span></dt><dd>${money(-s.offers)}</dd></div>
          <div><dt>Exchanges</dt><dd>${money(s.exchangeNet, { sign: true })}</dd></div>
        </dl>
      </section>

      <section class="card">
        <div class="card-head"><h2 class="h-panel">Top sellers</h2></div>
        ${top.length ? `<div class="hbars">${topRows}</div>` : '<p class="muted">Nothing sold yet today.</p>'}
      </section>

      ${stockCard}
      ${branchRows}

      <section class="card flush span">
        <div class="card-head"><h2 class="h-panel">Recent sales</h2><a class="link" href="#/sales">All sales ${icon('chevR', 'sm')}</a></div>
        ${recentRows ? `<div class="list">${recentRows}</div>` : '<p class="muted" style="padding:0 var(--card-pad,16px) var(--card-pad,16px)">No sales yet.</p>'}
      </section>
    </div>

    <div class="note">${icon('info', 'sm')}<span>Showing what the tills have synced. A new bill can take a minute or two to appear here.</span></div>
  </section>`;
}

export function mount(root) {
  wireCharts(root);
  countUp(root.querySelector('.hero-total'));
}

/** The day's total counts up when Today opens (not on the 2-minute refresh, and not when the
    phone asks for less motion). */
function countUp(el) {
  if (!el || el.closest('.page.still')) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = Number(el.dataset.cents) || 0;
  if (target <= 0) return;
  const start = performance.now();
  const dur = 900;
  const step = (now) => {
    if (!el.isConnected) return;
    const t = Math.min(1, (now - start) / dur);
    const v = Math.round(target * (1 - Math.pow(1 - t, 3)));
    el.innerHTML = moneyBig(v);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
