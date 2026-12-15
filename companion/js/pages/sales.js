import { TODAY, NOW, META, addDays, dayKey, billsFor, daySummary, findBill, SHOP } from '../data.js';
import { money, icon, esc, time, dateLong, empty, METHOD } from '../ui.js';
import { state, $, $$, openSheet, share } from '../core.js';
import { dec, num, exportButtons, wireExport, fileBase } from '../export.js';
import { openCalendar } from '../calendar.js';
import { billRow } from './today.js';

const FILTERS = [
  { v: 'all', l: 'All' },
  { v: 'cash', l: 'Cash' },
  { v: 'card', l: 'Card' },
  { v: 'online', l: 'Online & COD' },
  { v: 'offer', l: 'Offers' },
  { v: 'discount', l: 'Discounted' },
  { v: 'exchange', l: 'Exchanges' },
];
const ONLINE = new Set(['transfer', 'payhere', 'mintpay', 'koko', 'cod', 'gift']);

const matches = (b, f) => {
  if (f === 'all') return true;
  if (f === 'exchange') return b.kind === 'exchange';
  if (b.kind !== 'sale') return false;
  if (f === 'offer') return b.offer > 0;
  if (f === 'discount') return b.discount > 0;
  if (f === 'online') return b.payments.some((p) => ONLINE.has(p.method));
  return b.payments.some((p) => p.method === f);
};

function dayLabel(key) {
  const d = new Date(key + 'T12:00:00');
  if (key === TODAY) return ['Today', dateLong(d)];
  if (key === dayKey(addDays(NOW, -1))) return ['Yesterday', dateLong(d)];
  return [dateLong(d), d.getFullYear()];
}
const daysBack = (key) =>
  Math.round((new Date(TODAY + 'T12:00:00') - new Date(key + 'T12:00:00')) / 86400000);
const maxBack = () => (META.firstDay ? daysBack(META.firstDay) : 0);

const payText = (b) =>
  b.payments.map((p) => METHOD[p.method].label + ' ' + dec(p.amount)).join(' + ') || 'Even swap';
const itemsText = (b) =>
  b.kind === 'exchange'
    ? [...b.returned.map((l) => `returned ${l.qty}x ${l.name}`), ...b.added.map((l) => `${l.qty}x ${l.name}`)].join('; ')
    : b.lines.map((l) => `${l.qty}x ${l.name}`).join('; ');

function listHtml() {
  const q = state.salesQuery.trim().toLowerCase();
  const shown = billsFor(state.salesDay).filter(
    (b) =>
      matches(b, state.salesFilter) &&
      (!q ||
        b.no.toLowerCase().includes(q) ||
        (b.customer || '').toLowerCase().includes(q) ||
        (b.kind === 'sale'
          ? b.lines.some((l) => l.name.toLowerCase().includes(q))
          : [...b.returned, ...b.added].some((l) => l.name.toLowerCase().includes(q)))),
  );
  if (!shown.length) {
    return empty(
      q ? 'search' : 'sales',
      q ? 'No match' : 'No sales',
      q ? `No bill, customer or item matches “${q}”.` : 'No sales match this filter on this day.',
    );
  }
  return `<div class="list">${shown.map((b) => billRow(b)).join('')}</div>`;
}

export function render() {
  const [big, small] = dayLabel(state.salesDay);
  const s = daySummary(state.salesDay);
  const back = daysBack(state.salesDay);
  const all = billsFor(state.salesDay);
  const count = (f) => all.filter((b) => matches(b, f)).length;
  return `<section class="page">
    <header class="page-head"><div><h1>Sales</h1><p class="sub" id="sales-sum">${s.orders} bill${s.orders === 1 ? '' : 's'}${s.exchanges ? ` · ${s.exchanges} exchange${s.exchanges === 1 ? '' : 's'}` : ''} · ${money(s.net, { decimals: false })} net</p></div></header>
    <div class="date-step">
      <button id="day-prev" aria-label="Previous day" ${back >= maxBack() ? 'disabled' : ''}>${icon('chevL')}</button>
      <button type="button" class="d d-pick" id="day-pick" aria-label="Pick a day from the calendar. Showing ${esc(big)}">${icon('calendar', 'sm')}<span aria-live="polite">${big}<small>${small}</small></span></button>
      <button id="day-next" aria-label="Next day" ${back <= 0 ? 'disabled' : ''}>${icon('chevR')}</button>
    </div>
    <label class="field">${icon('search')}<input id="sales-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="Bill no., customer or item" value="${esc(state.salesQuery)}" aria-label="Search sales" /></label>
    <div class="chips" id="sales-chips" role="group" aria-label="Filter sales">
      ${FILTERS.map((f) => `<button class="chip" data-f="${f.v}" aria-pressed="${state.salesFilter === f.v}">${f.l}<span class="n num">${count(f.v)}</span></button>`).join('')}
    </div>
    <section class="card flush" id="sales-list">${listHtml()}</section>
    ${exportButtons('sales-export', icon)}
  </section>`;
}

export function mount(root, ctx) {
  const refresh = () => {
    $('#sales-list', root).innerHTML = listHtml();
  };
  wireExport(root, 'sales-export', (kind) => {
    const bills = billsFor(state.salesDay)
      .slice()
      .sort((a, b) => a.at - b.at);
    const name = fileBase('Sales', state.salesDay);
    if (kind === 'csv') {
      return {
        name,
        rows: [
          ['Bill', 'Type', 'Date', 'Time', 'Branch', 'Customer', 'Items', 'Subtotal', 'Discount', 'Offer savings', 'Total', 'Cost', 'Paid by'],
          ...bills.map((b) => [
            b.no,
            b.kind === 'sale' ? 'Sale' : 'Exchange',
            b.date,
            time(b.at),
            b.branchName,
            b.customer,
            itemsText(b),
            num(b.kind === 'sale' ? b.subtotal : 0),
            num(b.kind === 'sale' ? -b.discount : 0),
            num(b.kind === 'sale' ? -b.offer : 0),
            num(b.total),
            num(b.kind === 'sale' ? b.cost : 0),
            payText(b),
          ]),
        ],
      };
    }
    const s = daySummary(state.salesDay);
    return {
      name,
      doc: {
        title: 'Sales',
        subtitle: dayLabel(state.salesDay)[0] + ' · ' + state.salesDay,
        blocks: [
          {
            kv: [
              ['Bills', String(s.orders)],
              ['Exchanges', String(s.exchanges)],
              ['Net sales', money(s.net), true],
            ],
          },
          {
            table: {
              cols: [
                { h: 'Bill', w: 12 },
                { h: 'Time', w: 8 },
                { h: 'Customer', w: 14 },
                { h: 'Items', w: 32 },
                { h: 'Total', w: 12, align: 'r' },
                { h: 'Paid by', w: 14 },
              ],
              rows: bills.map((b) => [
                b.no,
                time(b.at),
                b.customer,
                itemsText(b).replace(/; /g, ', '),
                money(b.total),
                b.payments.map((p) => METHOD[p.method].label).join('+'),
              ]),
            },
          },
        ],
      },
    };
  });
  $('#sales-q', root).addEventListener('input', (e) => {
    state.salesQuery = e.target.value;
    refresh();
  });
  $('#sales-chips', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    state.salesFilter = b.dataset.f;
    $$('.chip', root).forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    refresh();
  });
  const step = (n) => {
    state.salesDay = dayKey(addDays(new Date(state.salesDay + 'T12:00:00'), n));
    ctx.rerender();
  };
  $('#day-pick', root).addEventListener('click', () =>
    openCalendar({
      selected: state.salesDay,
      onPick: (key) => {
        state.salesDay = key;
        ctx.rerender();
      },
    }),
  );
  $('#day-prev', root).addEventListener('click', () => step(-1));
  $('#day-next', root).addEventListener('click', () => step(1));
}

/* ───────── bill detail sheet ───────── */
// colour / size after the name, unless the POS name already carries them ("Shirt — M")
const variantOf = (l) => {
  const parts = String(l.variant || '').split(' / ').filter(Boolean);
  const name = String(l.name || '').toLowerCase();
  const rest = parts.filter((p) => !new RegExp(`(^|[^a-z0-9])${p.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(name));
  return rest.join(' / ');
};
const lineHtml = (l, { minus = false, offerName = '' } = {}) => `<div class="rline"><span class="q">${l.qty}×</span>
  <span><span class="nm">${esc(l.name)}</span>${variantOf(l) ? `<span class="muted"> ${esc(variantOf(l))}</span>` : ''}</span>
  <span class="num" style="font-weight:600">${minus ? '−' : ''}${money(l.total ?? l.gross, { decimals: false })}</span>
  ${l.lineDiscount ? `<span class="rline-note"><span>Discount</span><span class="num">${money(-l.lineDiscount, { decimals: false })}</span></span>` : ''}
  ${l.offer ? `<span class="rline-note gold"><span>${esc(offerName || 'Offer')}</span><span class="num">${money(-l.offer, { decimals: false })}</span></span>` : ''}</div>`;

/** "1:51 pm · Card · Main branch": the quiet line under the bill number. */
const sheetMeta = (b, pay) =>
  `<p class="sheet-meta">${[time(b.at), pay, b.branchName].filter(Boolean).map(esc).join(' · ')}</p>`;

function exchangeHtml(b) {
  return `
    ${sheetMeta(b, b.total ? `Exchange · ${METHOD[b.payments[0].method].label}` : 'Exchange · even swap')}
    ${b.returned.length ? `<h3 class="label" style="margin:4px 0 0">Returned</h3><div class="receipt-lines">${b.returned.map((l) => lineHtml(l, { minus: true })).join('')}</div>` : ''}
    ${b.added.length ? `<h3 class="label" style="margin:4px 0 0">Taken instead</h3><div class="receipt-lines">${b.added.map((l) => lineHtml(l)).join('')}</div>` : ''}
    <dl class="dl" style="margin:0">
      <div><dt>Returned</dt><dd>${money(-b.returnedTotal)}</dd></div>
      <div><dt>New items</dt><dd>${money(b.newTotal)}</dd></div>
      <div class="total"><dt>${b.total > 0 ? 'Customer paid' : b.total < 0 ? 'Refunded' : 'Difference'}</dt><dd>${money(Math.abs(b.total))}</dd></div>
      ${b.original ? `<div class="meta"><dt>Original bill</dt><dd><a class="link" href="#/sales/${encodeURIComponent(b.original)}">${esc(b.original)}</a></dd></div>` : ''}
      ${b.customer ? `<div class="meta"><dt>Customer</dt><dd>${esc(b.customer)}</dd></div>` : ''}
      <div class="meta"><dt>Branch</dt><dd>${esc(b.branchName)}</dd></div>
    </dl>
    ${b.note ? `<div class="note">${icon('note', 'sm')}<span>${esc(b.note)}</span></div>` : ''}`;
}

function saleHtml(b) {
  const pay = b.payments.length > 1 ? 'Cash + card' : METHOD[b.payments[0].method].label;
  // name the offer on its lines when the bill had just one; with several, the total row lists them
  const offerName = b.offers.length === 1 ? b.offers[0] : '';
  return `
    ${sheetMeta(b, pay)}
    <div class="receipt-lines">${b.lines.map((l) => lineHtml(l, { offerName })).join('')}</div>
    <dl class="dl" style="margin:0">
      <div><dt>Subtotal</dt><dd>${money(b.subtotal)}</dd></div>
      ${b.discount ? `<div><dt>Discount</dt><dd>${money(-b.discount)}</dd></div>` : ''}
      ${b.offer ? `<div class="gold"><dt>Offer savings${b.offers.length ? ' · ' + esc(b.offers.join(', ')) : ''}</dt><dd>${money(-b.offer)}</dd></div>` : ''}
      <div class="total"><dt>Total</dt><dd>${money(b.total)}</dd></div>
      ${b.payments.length > 1 ? b.payments.map((p) => `<div class="meta"><dt>${METHOD[p.method].label}</dt><dd>${money(p.amount)}</dd></div>`).join('') : ''}
      <div class="meta"><dt>Cost of goods</dt><dd>${money(b.cost)}</dd></div>
      <div class="meta"><dt>Gross profit</dt><dd>${money(b.total - b.cost)}</dd></div>
      ${b.customer ? `<div class="meta"><dt>Customer</dt><dd>${esc(b.customer)}</dd></div>` : ''}
      <div class="meta"><dt>Branch</dt><dd>${esc(b.branchName)}</dd></div>
    </dl>`;
}

export function openBill(no, onClose) {
  const b = findBill(no);
  if (!b) {
    return openSheet({
      title: 'Not found',
      html: empty('sales', 'No such bill', `Bill ${esc(no)} isn’t in the synced data (only the last 120 days are on this phone).`),
      onClose,
    });
  }
  const html = `${b.kind === 'exchange' ? exchangeHtml(b) : saleHtml(b)}
    <div class="note">${icon('info', 'sm')}<span>${new Date(b.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}. Edits, voids and exchanges are done at the till, not here.</span></div>
    <button class="btn ghost block" id="share-bill">${icon('share', 'sm')}Share this bill</button>`;
  const body = openSheet({ title: b.no, html, onClose });
  $('#share-bill', body).addEventListener('click', () => {
    const lines =
      b.kind === 'sale'
        ? b.lines.map((l) => `${l.qty}× ${l.name}  ${money(l.gross)}`)
        : [...b.returned.map((l) => `Returned ${l.qty}× ${l.name}`), ...b.added.map((l) => `${l.qty}× ${l.name}`)];
    share(`${SHOP.name} ${b.no}`, `${SHOP.name} ${b.no} · ${time(b.at)}\n${lines.join('\n')}\nTotal ${money(b.total)}`);
  });
  return body;
}
