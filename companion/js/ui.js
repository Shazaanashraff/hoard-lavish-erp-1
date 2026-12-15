/* Formatting + small view helpers. Money becomes a string HERE and nowhere else. */

export const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** integer cents → "Rs 1,250.50" (no float maths touches the value) */
export function money(cents, { decimals = true, sign = false } = {}) {
  const neg = cents < 0;
  const c = Math.abs(cents);
  const rs = Math.floor(c / 100);
  const ct = String(c % 100).padStart(2, '0');
  const body = `Rs ${group(rs)}${decimals ? '.' + ct : ''}`;
  return neg ? `−${body}` : sign && cents > 0 ? `+${body}` : body;
}
/** compact for chart readouts: "Rs 84.3k" */
export function moneyShort(cents) {
  const rs = Math.floor(Math.abs(cents) / 100);
  if (rs >= 1000000) return `Rs ${Math.floor(rs / 100000) / 10}M`;
  if (rs >= 1000) return `Rs ${Math.floor(rs / 100) / 10}k`;
  return `Rs ${rs}`;
}
/** hero style: big rupees, small cents */
export const moneyBig = (cents) => {
  const c = Math.abs(cents);
  return `<span>Rs ${group(Math.floor(c / 100))}</span><small>.${String(c % 100).padStart(2, '0')}</small>`;
};
export const pct = (part, whole) => (whole ? Math.round((part * 100) / whole) : 0);
export const deltaPct = (cur, prev) => (prev ? Math.round(((cur - prev) * 100) / prev) : 0);

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dow = (d) => DOW[d.getDay()];
export const mon = (d) => MON[d.getMonth()];
export const dateLong = (d) => `${dow(d)} ${d.getDate()} ${mon(d)}`;
/** "20 – 24 Nov" and "5 days · 2026" for a run of day keys (YYYY-MM-DD, oldest first). */
export function spanLabel(keys) {
  if (!keys.length) return ['', ''];
  const a = new Date(keys[0] + 'T12:00:00');
  const b = new Date(keys[keys.length - 1] + 'T12:00:00');
  const one = keys.length === 1;
  const big = one
    ? `${a.getDate()} ${mon(a)}`
    : a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
      ? `${a.getDate()} – ${b.getDate()} ${mon(b)}`
      : `${a.getDate()} ${mon(a)} – ${b.getDate()} ${mon(b)}`;
  const years =
    a.getFullYear() === b.getFullYear()
      ? `${a.getFullYear()}`
      : `${a.getFullYear()}–${b.getFullYear()}`;
  return [big, `${keys.length} day${one ? '' : 's'} · ${years}`];
}
export const time = (ms) => {
  const d = new Date(ms);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${m} ${ap}`;
};
export const hourLabel = (h) => `${h % 12 || 12}${h >= 12 ? 'p' : 'a'}`;
export const mmss = (secs) => {
  const s = Math.abs(secs);
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  if (s >= 3600)
    return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/* ───────── icons (24px stroke set) ───────── */
const P = {
  today: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  sales: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  reports: '<path d="M4 20V11M10 20V4M16 20v-6M22 20H2"/>',
  games:
    '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><circle cx="8.5" cy="8.5" r=".6" fill="currentColor"/><circle cx="15.5" cy="8.5" r=".6" fill="currentColor"/><circle cx="12" cy="12" r=".6" fill="currentColor"/><circle cx="8.5" cy="15.5" r=".6" fill="currentColor"/><circle cx="15.5" cy="15.5" r=".6" fill="currentColor"/>',
  suppliers:
    '<path d="M2.5 6.5h11v10h-11zM13.5 9.5h4l4 3.5v3.5h-8"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
  calendar:
    '<rect x="3.500" y="5" width="17" height="15.500" rx="3"/><path d="M3.500 10h17M8 3v4M16 3v4"/>',
  chevR: '<path d="m9 6 6 6-6 6"/>',
  chevL: '<path d="m15 6-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  dine: '<path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 8h3.5"/>',
  take: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  online:
    '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-8h5l3 8M10 9 8.5 6H6M13 6h3"/>',
  cash: '<rect x="3" y="6.5" width="18" height="11" rx="2"/><circle cx="12" cy="12" r="2.4"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18"/>',
  platform: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5z"/><path d="m4 8.5 8 4.5 8-4.5M12 13v7"/>',
  wifiOff:
    '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 3-1.8M10.7 5.1A15 15 0 0 1 22 9M2 9a15 15 0 0 1 3.5-2.5M12 20h.01"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  share:
    '<path d="M12 15V4M8 7.5 12 4l4 3.5M6 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-1"/>',
  phone:
    '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1.5 1.5 0 0 1-1.5 1.5A15.500 15.500 0 0 1 3.500 5.500 1.500 1.500 0 0 1 5 4z"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m3.500 8 8.500 6 8.500-6"/>',
  bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500a2 2 0 0 0 4 0"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.500-4M4 4v4h4M4 13a8 8 0 0 0 14.500 4M20 20v-4h-4"/>',
  tag: '<path d="M3.500 12.500V4.500h8l9 9-8 8z"/><circle cx="8" cy="9" r="1"/>',
  note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8.500 9h7M8.500 13h4"/>',
  out: '<path d="M10 5H5.500a1.500 1.500 0 0 0-1.500 1.500v11A1.500 1.500 0 0 0 5.500 19H10M15 8l4 4-4 4M19 12H9"/>',
  home2:
    '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  store:
    '<path d="M4 9.500 5.500 4h13L20 9.500M4 9.500a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0 2.700 2.700 0 0 0 5.300 0M5 12.500V20h14v-7.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
  ban: '<circle cx="12" cy="12" r="8.500"/><path d="m6 6 12 12"/>',
  box: '<path d="M4 8 12 4l8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
  bank: '<path d="M3 9.5 12 4l9 5.5M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3 20h18"/>',
  split: '<path d="M12 4v6M12 10 6 20M12 10l6 10"/>',
  swap: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  bag: '<path d="M5.5 8h13l-1 12h-11z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
};
export const icon = (name, cls = '') =>
  `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;

/** Payment methods as the POS records them (sales.payment_method). Cash+Card is split into
    cash and card by its stored amounts. */
export const METHOD = {
  cash: { label: 'Cash', icon: 'cash', color: '#4D7C3F', sub: 'In the drawer' },
  card: { label: 'Card', icon: 'card', color: '#3F6B6B', sub: 'Card machine' },
  transfer: { label: 'Bank transfer', icon: 'bank', color: '#7B3F4E', sub: 'Straight to the bank' },
  payhere: { label: 'PayHere', icon: 'platform', color: '#C9992B', sub: 'Online payment' },
  mintpay: { label: 'MintPay', icon: 'platform', color: '#CB6D3F', sub: 'Pay in instalments' },
  koko: { label: 'Koko', icon: 'platform', color: '#6E7B4B', sub: 'Pay in instalments' },
  cod: { label: 'Cash on delivery', icon: 'take', color: '#8B8371', sub: 'Collected by the courier' },
  gift: { label: 'Gift card', icon: 'tag', color: '#A9781F', sub: 'Redeemed gift cards' },
};
/** Display order of payment methods everywhere. */
export const METHODS = ['cash', 'card', 'transfer', 'payhere', 'mintpay', 'koko', 'cod', 'gift'];

export const badge = (text, kind = '', ic = '') =>
  `<span class="badge ${kind}">${ic ? icon(ic, 'sm') : ''}${esc(text)}</span>`;

export const delta = (v, suffix = '', onRed = false) => {
  if (v === 0) return badge(`0%${suffix}`, onRed ? 'on-red' : '');
  const up = v > 0;
  return badge(
    `${Math.abs(v)}%${suffix}`,
    onRed ? 'on-red' : up ? 'ok' : 'bad',
    up ? 'up' : 'down',
  );
};

export function segmented(id, options, active) {
  const i = Math.max(
    0,
    options.findIndex((o) => o.v === active),
  );
  return `<div class="seg" id="${id}" role="tablist" style="--n:${options.length};--i:${i}">
    <span class="seg-thumb" aria-hidden="true"></span>
    ${options.map((o) => `<button role="tab" data-v="${o.v}" aria-selected="${o.v === active}">${esc(o.l)}</button>`).join('')}
  </div>`;
}

/**
 * Bar chart. items: [{v, label, axis?, now?, zero?}]. Height is a % (static); only the
 * entrance animates (opacity + translateY). `readout` is wired in app.js via [data-chart].
 */
export function barChart(id, items, { axisEvery = 1, tall = false, hero = false } = {}) {
  const max = Math.max(1, ...items.map((i) => i.v));
  return `<div class="chart" id="${id}" data-chart tabindex="0" role="img" aria-label="Bar chart. Use arrow keys to read each bar.">
    <div class="bars" ${tall ? 'style="--bar-h:160px"' : ''}>
      ${items
        .map(
          (
            it,
            k,
          ) => `<div class="bar ${it.now ? 'now' : ''} ${it.v === 0 ? 'zero' : ''}" data-i="${k}" style="--k:${k}">
            <i style="--v:${Math.max(2, Math.round((it.v * 100) / max))}%"></i></div>`,
        )
        .join('')}
    </div>
    <div class="bar-axis">${items.map((it, k) => `<span class="${k % axisEvery ? 'sparse' : ''}">${esc(it.axis ?? '')}</span>`).join('')}</div>
  </div>`;
}

export function skeletons(...heights) {
  return heights.map((h) => `<div class="skel" style="--h:${h}px"></div>`).join('');
}

export function empty(ic, title, text, action = '') {
  return `<div class="empty"><div class="art">${icon(ic, 'lg')}</div><b>${esc(title)}</b><p>${esc(text)}</p>${action}</div>`;
}
