import {
  TODAY,
  NOW,
  META,
  SHOP,
  ACCENT,
  accentFor,
  addDays,
  dayKey,
  daySummary,
  rangeKeys,
  dateRange,
  shiftRange,
  billsFor,
  summarise,
  heatmap,
  expenseSummary,
  itemsSold,
  branchName,
  VIEW,
} from '../data.js';
import {
  money,
  pct,
  deltaPct,
  delta,
  icon,
  esc,
  segmented,
  barChart,
  hourLabel,
  spanLabel,
  dateLong,
  dow,
  time,
  METHOD,
  METHODS,
} from '../ui.js';
import { state, $, $$, wireSeg, wireCharts, registerChart, share } from '../core.js';
import { dec, num, int, exportButtons, wireExport, fileBase } from '../export.js';
import { openCalendar } from '../calendar.js';
import { payCard } from './today.js';

const RANGES = [
  { v: 'day', l: 'Day' },
  { v: 'week', l: '7 days' },
  { v: 'month', l: '30 days' },
  { v: 'custom', l: 'Dates' },
];
const DAYS = { day: 1, week: 7, month: 30 };

function period() {
  const r = state.repRange;
  if (r === 'day') return { keys: [state.repDay], n: 1 };
  if (r === 'custom') {
    const keys = dateRange(state.repFrom, state.repTo);
    return { keys, n: keys.length };
  }
  return { keys: rangeKeys(TODAY, DAYS[r]), n: DAYS[r] };
}
const dayName = (key) => {
  if (key === TODAY) return 'Today';
  if (key === dayKey(addDays(NOW, -1))) return 'Yesterday';
  return dateLong(new Date(key + 'T12:00:00'));
};
const daysBack = (key) =>
  Math.round((new Date(TODAY + 'T12:00:00') - new Date(key + 'T12:00:00')) / 86400000);
const maxBack = () => (META.firstDay ? daysBack(META.firstDay) : 0);
const hLong = (h) => `${h % 12 || 12} ${h >= 12 ? 'pm' : 'am'}`;

/* compare with the period just before, cut at the same time of day while today is unfinished */
const upTo = (bills) => {
  const cut = NOW.getHours() * 60 + NOW.getMinutes();
  return bills.filter((b) => {
    const d = new Date(b.at);
    return d.getHours() * 60 + d.getMinutes() <= cut;
  });
};
function summaryFor() {
  if (state.repRange === 'day') {
    const prevKey = dayKey(addDays(new Date(state.repDay + 'T12:00:00'), -7));
    return {
      cur: daySummary(state.repDay),
      prev: state.repDay === TODAY ? summarise(upTo(billsFor(prevKey))) : daySummary(prevKey),
    };
  }
  const { keys, n } = period();
  const end = keys[keys.length - 1];
  const prevKeys = rangeKeys(dayKey(addDays(new Date(keys[0] + 'T12:00:00'), -1)), n);
  const prevBills = prevKeys.flatMap((k, i) =>
    i === prevKeys.length - 1 && end === TODAY ? upTo(billsFor(k)) : billsFor(k),
  );
  return { cur: summarise(keys.flatMap(billsFor)), prev: summarise(prevBills) };
}

function chartCard(s) {
  if (state.repRange === 'day') {
    const isToday = state.repDay === TODAY;
    const hours = Array.from({ length: SHOP.closes - SHOP.opens + 1 }, (_, k) => SHOP.opens + k);
    const items = hours.map((h) => ({ v: Math.max(0, s.byHour[h]), axis: hourLabel(h), h, now: isToday && h === NOW.getHours() }));
    const peak = items.reduce((a, b) => (b.v > a.v ? b : a), items[0]);
    registerChart(
      'rep-chart',
      items,
      (it) => `<span>${hLong(it.h)}</span><b>${it.v ? money(it.v, { decimals: false }) : 'Nothing'}</b>`,
      peak.v
        ? `<span>Peak hour · ${hLong(peak.h)}</span><b>${money(peak.v, { decimals: false })}</b>`
        : '<span>No sales this day</span><b></b>',
    );
    return `<div class="chart-readout" data-readout="rep-chart"></div>${barChart('rep-chart', items, { axisEvery: 3, tall: true })}`;
  }
  const { keys } = period();
  const custom = state.repRange === 'custom';
  const items = keys.map((k, i) => {
    const d = new Date(k + 'T12:00:00');
    const stepN = Math.max(1, Math.ceil(keys.length / 6));
    const axis =
      state.repRange === 'week' || (custom && keys.length <= 7)
        ? dow(d)
        : custom
          ? i % stepN === 0 || d.getDate() === 1
            ? String(d.getDate())
            : ''
          : d.getDate() % 5 === 0
            ? String(d.getDate())
            : '';
    return { v: Math.max(0, daySummary(k).net), axis, key: k, now: k === TODAY };
  });
  registerChart(
    'rep-chart',
    items,
    (it) => `<span>${dayName(it.key)} · ${dow(new Date(it.key + 'T12:00:00'))}</span><b>${money(it.v, { decimals: false })}</b>`,
    `<span>Daily average</span><b>${money(Math.round(s.net / keys.length), { decimals: false })}</b>`,
  );
  return `<div class="chart-readout" data-readout="rep-chart"></div>${barChart('rep-chart', items, { tall: true })}`;
}

function zReport(s, ex) {
  return `<dl class="dl" style="margin:0">
    <div><dt>Gross sales <span class="muted">(list prices)</span></dt><dd>${money(s.gross)}</dd></div>
    <div><dt>Discounts <span class="muted">(${s.discountCount})</span></dt><dd>${money(-s.discounts)}</dd></div>
    <div><dt>Offer savings <span class="muted">(${s.offerCount})</span></dt><dd>${money(-s.offers)}</dd></div>
    <div><dt>Sales</dt><dd>${money(s.salesNet)}</dd></div>
    <div><dt>Exchanges <span class="muted">(${s.exchanges})</span></dt><dd>${money(s.exchangeNet, { sign: true })}</dd></div>
    <div class="total"><dt>Net sales</dt><dd>${money(s.net)}</dd></div>
    <div><dt>Cost of goods</dt><dd>${money(-s.cost)}</dd></div>
    <div class="total"><dt>Gross profit</dt><dd>${money(s.profit)}</dd></div>
    <div><dt>Expenses</dt><dd>${money(-ex.total)}</dd></div>
    <div class="total"><dt>After expenses</dt><dd>${money(s.profit - ex.total)}</dd></div>
    <div class="meta"><dt>Bills</dt><dd>${s.orders}</dd></div>
    <div class="meta"><dt>Average bill</dt><dd>${money(s.avg)}</dd></div>
    <div class="meta"><dt>Pieces sold</dt><dd>${s.items}</dd></div>
  </dl>`;
}

const mergedCats = (s) =>
  Object.entries(s.byCat)
    .filter(([, v]) => v)
    .map(([name, v]) => ({ name, v, accent: accentFor(name) }))
    .sort((a, b) => b.v - a.v);

function categories(s) {
  const cats = mergedCats(s);
  const total = cats.reduce((a, c) => a + c.v, 0);
  if (!total) return '<p class="muted">No sales in this period.</p>';
  return `<div class="hbars">${cats
    .map(
      (c) => `<div><div class="hbar-top"><span style="display:flex;align-items:center;gap:8px"><span class="sw" style="width:10px;height:10px;border-radius:3px;background:${ACCENT[c.accent]}"></span>${esc(c.name)}</span><b>${money(c.v, { decimals: false })} <span class="muted" style="font-weight:400">${pct(c.v, total)}%</span></b></div>
      <div class="hbar-track"><i style="--v:${pct(c.v, total)}%;--c:${ACCENT[c.accent]}"></i></div></div>`,
    )
    .join('')}</div>`;
}

function products(s) {
  const top = Object.values(s.byProduct).sort((a, b) => b.total - a.total);
  if (!top.length) return '<p class="muted">No sales in this period.</p>';
  const max = top[0].total || 1;
  return `<div class="hbars">${top
    .slice(0, 8)
    .map(
      (p, i) => `<div><div class="hbar-top"><span style="display:flex;align-items:center;min-width:0"><span class="rank">${i + 1}</span><span class="trunc">${esc(p.name)}</span><span class="muted" style="margin-left:8px;white-space:nowrap">${p.qty}×</span></span><b>${money(p.total, { decimals: false })}</b></div>
      <div class="hbar-track"><i style="--v:${pct(p.total, max)}%;--c:${ACCENT[accentFor(p.cat)]}"></i></div></div>`,
    )
    .join('')}</div>`;
}

function itemsSoldCard() {
  const r = itemsSold(period().keys);
  if (!r.groups.length) return '<p class="muted">No sales in this period.</p>';
  return `<div class="is-groups">${r.groups
    .map(
      (g) => `<div class="is-group">
      <div class="is-head"><span class="is-cat"><span class="sw" style="background:${ACCENT[g.accent]}"></span>${esc(g.name)}</span><span class="muted">${g.qty} sold</span><b>${money(g.net, { decimals: false })}</b></div>
      <ul class="is-list">${g.items
        .map(
          (it) =>
            `<li><span class="trunc">${esc(it.name)}</span><span class="is-qty">${it.qty}×</span><b>${money(it.net, { decimals: false })}</b>${
              it.gross !== it.net ? `<small>${money(it.gross, { decimals: false })} at list price</small>` : ''
            }</li>`,
        )
        .join('')}</ul></div>`,
    )
    .join('')}</div>
    <dl class="dl" style="margin:12px 0 0">
      <div><dt>Items</dt><dd>${money(r.salesNet)}</dd></div>
      <div><dt>Exchanges</dt><dd>${money(r.exchangeNet, { sign: true })}</dd></div>
      <div class="total"><dt>Net sales</dt><dd>${money(r.net)}</dd></div>
    </dl>
    <p class="muted" style="margin-top:8px;font-size:12px">Sizes and colours of one product are counted together. Each item carries its share of its bill’s discounts and offers, so the items add up to the sales total.</p>`;
}

function expensesCard(ex) {
  if (!ex.rows.length) return '<p class="muted">No expenses recorded in this period.</p>';
  return `<dl class="dl" style="margin:0">
    ${ex.byCat.map((c) => `<div><dt>${esc(c.name)}</dt><dd>${money(c.v)}</dd></div>`).join('')}
    <div class="total"><dt>Total expenses</dt><dd>${money(ex.total)}</dd></div>
    <div class="meta"><dt>Paid in cash</dt><dd>${money(ex.cash)}</dd></div>
  </dl>`;
}

function heat() {
  const { grid, max } = heatmap();
  if (!max) return '<p class="muted">No sales in the last 28 days.</p>';
  const order = [1, 2, 3, 4, 5, 6, 0];
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const hrs = Array.from({ length: 14 }, (_, i) => i + 9);
  let best = { v: 0, d: 0, h: 9 };
  order.forEach((d) => grid[d].forEach((v, i) => v > best.v && (best = { v, d, h: i + 9 })));
  return `<div class="heat" role="img" aria-label="Busiest time: ${names[best.d]} around ${hLong(best.h)}">
      <span></span>${hrs.map((h) => `<span class="hd">${h % 3 === 0 ? hourLabel(h) : ''}</span>`).join('')}
      ${order
        .map((d) => `<span class="dy">${names[d]}</span>${grid[d].map((v) => `<span class="c" style="--l:${Math.round((v / max) * 88)}"></span>`).join('')}`)
        .join('')}
    </div>
    <p class="muted" style="margin-top:12px;font-size:13px;line-height:18px">Last 28 days. Busiest: <b style="color:var(--ink)">${names[best.d]} around ${hLong(best.h)}</b>.</p>`;
}

function reportFile(kind) {
  const { cur: s } = summaryFor();
  const keys = period().keys;
  const ex = expenseSummary(keys);
  const isDay = state.repRange === 'day';
  const label = state.repRange === 'custom' ? spanLabel(keys).join(' · ') : RANGES.find((r) => r.v === state.repRange).l;
  const title = (isDay ? 'Day report' : 'Summary · ' + label) + ' · ' + branchName(VIEW.branch);
  const when = isDay ? keys[0] : keys[0] + ' to ' + keys[keys.length - 1];
  const methods = METHODS.filter((m) => s.byMethod[m]).map((m) => [METHOD[m].label, s.byMethod[m]]);
  const cats = mergedCats(s);
  const sold = itemsSold(keys);
  const name = fileBase(isDay ? 'Day-report' : 'Summary-' + keys.length + '-days', isDay ? keys[0] : keys[0] + '-to-' + keys[keys.length - 1]);
  const summaryRows = [
    ['Gross sales (list prices)', s.gross],
    ['Discounts', -s.discounts],
    ['Offer savings', -s.offers],
    ['Sales', s.salesNet],
    ['Exchanges', s.exchangeNet],
    ['Net sales', s.net],
    ['Cost of goods', -s.cost],
    ['Gross profit', s.profit],
    ['Expenses', -ex.total],
    ['After expenses', s.profit - ex.total],
  ];

  if (kind === 'csv') {
    const bills = keys.flatMap(billsFor).slice().sort((a, b) => a.at - b.at);
    const rows = [
      [SHOP.name + ' ' + title, when],
      [],
      ['Summary'],
      ...summaryRows.map(([l, v]) => [l, num(v)]),
      ['Bills', int(s.orders)],
      ['Exchanges', int(s.exchanges)],
      ['Average bill', num(s.avg)],
      ['Pieces sold', int(s.items)],
      [],
      ['Payments', 'Amount'],
      ...methods.map(([l, v]) => [l, num(v)]),
      [],
      ['Sales by category', 'Amount'],
      ...cats.map((c) => [c.name, num(c.v)]),
      [],
      ['Items sold', 'Category', 'Quantity', 'List price total', 'Net'],
    ];
    for (const g of sold.groups) {
      for (const it of g.items) rows.push([it.name, g.name, int(it.qty), num(it.gross), num(it.net)]);
      rows.push(['Total', g.name, int(g.qty), num(g.gross), num(g.net)]);
    }
    rows.push([], ['Expenses', 'Amount'], ...ex.byCat.map((c) => [c.name, num(c.v)]), ['Total expenses', num(ex.total)], []);
    rows.push(['Bills'], ['Bill', 'Type', 'Date', 'Time', 'Branch', 'Customer', 'Total', 'Cost', 'Paid by']);
    for (const b of bills)
      rows.push([
        b.no,
        b.kind === 'sale' ? 'Sale' : 'Exchange',
        b.date,
        time(b.at),
        b.branchName,
        b.customer,
        num(b.total),
        num(b.kind === 'sale' ? b.cost : 0),
        b.payments.map((p) => METHOD[p.method].label + ' ' + dec(p.amount)).join(' + '),
      ]);
    return { name, rows };
  }

  const blocks = [
    { h: 'Summary' },
    {
      kv: [
        ...summaryRows.map(([l, v]) => [l, money(v), l === 'Net sales' || l === 'Gross profit']),
        ['Bills', String(s.orders)],
        ['Average bill', money(s.avg)],
        ['Pieces sold', String(s.items)],
      ],
    },
    { h: 'Payments' },
    { table: { cols: [{ h: 'Method', w: 30 }, { h: 'Amount', w: 16, align: 'r' }], rows: methods.map(([l, v]) => [l, money(v)]) } },
    { h: 'Sales by category' },
    { table: { cols: [{ h: 'Category', w: 40 }, { h: 'Amount', w: 20, align: 'r' }], rows: cats.map((c) => [c.name, money(c.v)]) } },
    { h: 'Items sold' },
    ...sold.groups.map((g) => ({
      table: {
        cols: [
          { h: g.name + ' · ' + g.qty + ' sold', w: 40 },
          { h: 'Qty', w: 8, align: 'r' },
          { h: 'Net', w: 16, align: 'r' },
        ],
        rows: [...g.items.map((it) => [it.name, String(it.qty), money(it.net)]), { bold: true, cells: ['Total', String(g.qty), money(g.net)] }],
      },
    })),
    { h: 'Expenses' },
    {
      table: {
        cols: [{ h: 'Category', w: 40 }, { h: 'Amount', w: 16, align: 'r' }],
        rows: [...ex.byCat.map((c) => [c.name, money(c.v)]), { bold: true, cells: ['Total expenses', money(ex.total)] }],
      },
    },
  ];
  return { name, doc: { title, subtitle: isDay ? dayName(keys[0]) + ' · ' + keys[0] : when, blocks } };
}

function pane() {
  const { cur: s, prev } = summaryFor();
  const ex = expenseSummary(period().keys);
  const rangeNote = state.repRange === 'day' ? 'vs same day last week' : `vs previous ${period().n} days`;
  const head =
    state.repRange === 'day'
      ? `<div class="date-step">
          <button id="rd-prev" aria-label="Previous day" ${daysBack(state.repDay) >= maxBack() ? 'disabled' : ''}>${icon('chevL')}</button>
          <button type="button" class="d d-pick" id="rd-pick" aria-label="Pick a day from the calendar. Showing ${esc(dayName(state.repDay))}">${icon('calendar', 'sm')}<span>${dayName(state.repDay)}<small>${new Date(state.repDay + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</small></span></button>
          <button id="rd-next" aria-label="Next day" ${daysBack(state.repDay) <= 0 ? 'disabled' : ''}>${icon('chevR')}</button></div>`
      : state.repRange === 'custom'
        ? (() => {
            const { keys, n } = period();
            const [big, small] = spanLabel(keys);
            return `<div class="date-step">
          <button id="rd-prev" aria-label="Earlier ${n} days" ${state.repFrom <= (META.firstDay || state.repFrom) ? 'disabled' : ''}>${icon('chevL')}</button>
          <button type="button" class="d d-pick" id="rd-pick" aria-label="Change the dates. Showing ${esc(big)}">${icon('calendar', 'sm')}<span>${esc(big)}<small>${esc(small)}</small></span></button>
          <button id="rd-next" aria-label="Later ${n} days" ${state.repTo >= TODAY ? 'disabled' : ''}>${icon('chevR')}</button></div>`;
          })()
        : '';
  return `${head}
    <div class="two">
      <section class="card span">
        <div class="card-head" style="margin-bottom:4px"><div><span class="label">Net sales</span><div style="font:600 40px/48px var(--font-display);font-variant-numeric:tabular-nums">${money(s.net, { decimals: false })}</div></div></div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:16px">${prev.net ? delta(deltaPct(s.net, prev.net)) : ''}<span class="muted" style="font-size:13px">${prev.net ? rangeNote : 'Nothing to compare with in the earlier period'}</span></div>
        ${chartCard(s)}
      </section>
      <section class="card"><div class="card-head"><h2 class="h-panel">${state.repRange === 'day' ? 'Day report' : 'Summary'}</h2></div>${zReport(s, ex)}</section>
      <section class="card"><div class="card-head"><h2 class="h-panel">Payments</h2></div>${payCard(s, false)}</section>
      <section class="card"><div class="card-head"><h2 class="h-panel">Expenses</h2></div>${expensesCard(ex)}</section>
      <section class="card"><div class="card-head"><h2 class="h-panel">By category</h2></div>${categories(s)}</section>
      <section class="card"><div class="card-head"><h2 class="h-panel">Best sellers</h2></div>${products(s)}</section>
      <section class="card span" id="items-sold"><div class="card-head"><h2 class="h-panel">Items sold</h2></div>${itemsSoldCard()}</section>
      <section class="card span"><div class="card-head"><h2 class="h-panel">Busiest times</h2></div>${heat()}</section>
    </div>
    ${exportButtons('rep-export', icon)}
    <button class="btn ghost block" id="share-z">${icon('share', 'sm')}Share this ${state.repRange === 'day' ? 'day report' : 'summary'}</button>`;
}

export function render() {
  return `<section class="page">
    <header class="page-head"><div><h1>Reports</h1><p class="sub">${esc(branchName(VIEW.branch))} · read-only</p></div></header>
    ${segmented('rep-seg', RANGES, state.repRange)}
    <div class="pane" id="rep-pane" style="display:grid;gap:16px">${pane()}</div>
  </section>`;
}

export function mount(root) {
  const bind = () => {
    wireCharts(root);
    $('#rd-prev', root)?.addEventListener('click', () => step(-1));
    $('#rd-next', root)?.addEventListener('click', () => step(1));
    $('#rd-pick', root)?.addEventListener('click', () => {
      const custom = state.repRange === 'custom';
      openCalendar({
        selected: state.repDay,
        from: custom ? state.repFrom : undefined,
        to: custom ? state.repTo : undefined,
        onPick: (key) => {
          state.repDay = key;
          setTab('day');
        },
        onRange: (from, to) => {
          state.repFrom = from;
          state.repTo = to;
          setTab('custom');
        },
      });
    });
    wireExport(root, 'rep-export', reportFile);
    $('#share-z', root).addEventListener('click', () => {
      const { cur: s } = summaryFor();
      const ex = expenseSummary(period().keys);
      const title =
        state.repRange === 'day'
          ? `Day report · ${dayName(state.repDay)}`
          : `Summary · ${state.repRange === 'custom' ? spanLabel(period().keys).join(' · ') : RANGES.find((r) => r.v === state.repRange).l}`;
      share(
        `${SHOP.name} ${title}`,
        `${SHOP.name} (${branchName(VIEW.branch)}) — ${title}\nNet sales ${money(s.net)}\n${s.orders} bills · avg ${money(s.avg)} · ${s.items} pieces\nGross profit ${money(s.profit)} · expenses ${money(ex.total)}\n${METHODS.filter((m) => s.byMethod[m])
          .map((m) => `${METHOD[m].label} ${money(s.byMethod[m])}`)
          .join(' · ')}`,
      );
    });
  };
  const redraw = () => {
    $('#rep-pane', root).innerHTML = pane();
    bind();
  };
  const seg = $('#rep-seg', root);
  const setTab = (v) => {
    state.repRange = v;
    seg.style.setProperty('--i', RANGES.findIndex((r) => r.v === v));
    $$('[role=tab]', seg).forEach((t) => t.setAttribute('aria-selected', String(t.dataset.v === v)));
    redraw();
  };
  const step = (n) => {
    if (state.repRange === 'custom') {
      const r = shiftRange(state.repFrom, state.repTo, n, { first: META.firstDay, last: TODAY });
      state.repFrom = r.from;
      state.repTo = r.to;
    } else {
      state.repDay = dayKey(addDays(new Date(state.repDay + 'T12:00:00'), n));
    }
    redraw();
  };
  wireSeg(seg, (v) => {
    state.repRange = v;
    if (v === 'custom' && state.repFrom === state.repTo) {
      const keys = rangeKeys(state.repDay, 7).filter((k) => !META.firstDay || k >= META.firstDay);
      state.repFrom = keys[0] || state.repDay;
      state.repTo = state.repDay;
    }
    redraw();
  });
  bind();
}
