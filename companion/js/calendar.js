/* Calendar day picker: a month grid in the shared bottom sheet.
   Days the shop sold on are shaded by how busy they were. Tap a day to look at it.
   Where a page can show several days at once (Reports), press and drag across days, or hold a day
   and tap another, or switch on "Several days" and tap the first and the last day.
   Reads only data already on the phone (the synced bills): nothing is fetched or written. */

import { TODAY, META, billsFor, daySummary, monthGrid, dateRange } from './data.js';
import { money, icon, esc, spanLabel } from './ui.js';
import { openSheet, hideSheet, $, $$ } from './core.js';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOLD_MS = 420;

const parts = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return { y, m: m - 1, d };
};
const monthIndex = (y, m) => y * 12 + m;

function grid(y, m) {
  return monthGrid(y, m, {
    first: META.firstDay,
    last: TODAY,
    net: (k) => daySummary(k).net,
    orders: (k) => billsFor(k).filter((b) => b.kind === 'sale').length,
  });
}

function monthHtml(y, m) {
  const g = grid(y, m);
  const head = WEEK.map((d) => `<span class="cal-dow" aria-hidden="true">${d}</span>`).join('');
  // always six week-rows, so the sheet keeps one height as you page between months
  const padded = [...g.cells, ...Array.from({ length: 42 - g.cells.length }, () => null)];
  const cells = padded
    .map((c) => {
      if (!c) return '<span class="cal-blank"></span>';
      const label = `${c.day} ${MONTHS[m]} ${y}${
        c.orders
          ? `, ${c.orders} order${c.orders === 1 ? '' : 's'}, ${money(c.net, { decimals: false })}`
          : ', no sales'
      }`;
      return `<button type="button" class="cal-day" data-day="${c.key}" data-level="${c.level}" aria-pressed="false" ${
        c.key === TODAY ? 'data-today' : ''
      } ${c.inRange ? '' : 'disabled'} aria-label="${esc(label)}">${c.day}</button>`;
    })
    .join('');
  const summary = g.open
    ? `<b>${money(g.total, { decimals: false })}</b> net across ${g.open} day${g.open === 1 ? '' : 's'} with sales`
    : 'No sales synced for this month';
  return `<div class="cal-grid">${head}${cells}</div><p class="cal-sum">${summary}</p>`;
}

/**
 * Opens the calendar.
 *  selected   the day to show as picked (YYYY-MM-DD)
 *  from, to   a range to show as picked (only with onRange)
 *  onPick(k)  a single day was chosen
 *  onRange(from, to)  several days were chosen; leave out where a page can only show one day
 */
export function openCalendar({ selected, from, to, onPick, onRange }) {
  const canRange = typeof onRange === 'function';
  const start = parts(from || selected || TODAY);
  const last = parts(TODAY);
  const first = parts(META.firstDay || TODAY);
  const minM = monthIndex(first.y, first.m);
  const maxM = monthIndex(last.y, last.m);
  let view = Math.min(maxM, Math.max(minM, monthIndex(start.y, start.m)));

  // `sel` is the range being built: {from, to} with `to` null until the last day is chosen
  let multi = canRange && !!from && !!to && from !== to;
  let sel = multi ? { from, to } : null;
  let drag = null; // {anchor, cur, timer}
  let held = false; // a hold has just started a range
  let quiet = null; // {day, until}: the click that ends a hold on a day is not a tap on it

  const body = openSheet({
    title: canRange ? 'Pick days' : 'Pick a day',
    html: `<div class="cal">
      ${
        canRange
          ? `<div class="cal-modes">
        <button type="button" class="chip" id="cal-multi" aria-pressed="false">${icon('calendar', 'sm')}Several days</button>
        <span class="cal-hint" id="cal-hint"></span></div>`
          : ''
      }
      <div class="cal-nav">
        <button type="button" class="icon-btn" id="cal-prev" aria-label="Previous month">${icon('chevL')}</button>
        <div class="cal-title" id="cal-title" aria-live="polite"></div>
        <button type="button" class="icon-btn" id="cal-next" aria-label="Next month">${icon('chevR')}</button>
      </div>
      <div id="cal-body"></div>
      <div class="cal-key" aria-hidden="true"><span>Quieter</span><i data-level="1"></i><i data-level="2"></i><i data-level="3"></i><i data-level="4"></i><span>Busier</span></div>
      <div class="cal-range" id="cal-range" hidden>
        <p id="cal-range-sum" aria-live="polite"></p>
        <button type="button" class="btn primary block" id="cal-apply"></button>
      </div>
      <button type="button" class="btn ghost block" id="cal-today">Jump to today</button>
    </div>`,
  });

  /* what is highlighted right now: the live drag, else the range being built, else the one day */
  const current = () => {
    if (drag && drag.cur !== drag.anchor)
      return drag.anchor <= drag.cur ? [drag.anchor, drag.cur] : [drag.cur, drag.anchor];
    if (sel) return [sel.from, sel.to || sel.from];
    return selected && !multi ? [selected, selected] : null;
  };
  const mark = () => {
    const r = current();
    $$('.cal-day', body).forEach((el) => {
      const k = el.dataset.day;
      let v = '';
      if (r) {
        if (k === r[0] && k === r[1]) v = 'one';
        else if (k === r[0]) v = 'start';
        else if (k === r[1]) v = 'end';
        else if (k > r[0] && k < r[1]) v = 'mid';
      }
      el.dataset.range = v;
      el.setAttribute('aria-pressed', String(v !== '' && v !== 'mid'));
    });
  };
  const foot = () => {
    if (!canRange) return;
    $('#cal-multi', body).setAttribute('aria-pressed', String(multi));
    $('#cal-hint', body).textContent = multi
      ? 'Tap the first day, then the last day'
      : 'Tap a day. Press and drag to pick several';
    const box = $('#cal-range', body);
    box.hidden = !multi;
    $('#cal-today', body).hidden = multi && view === maxM;
    if (!multi) return;
    const ready = sel && sel.to;
    const keys = ready ? dateRange(sel.from, sel.to) : [];
    const net = keys.reduce((a, k) => a + daySummary(k).net, 0);
    const [big, small] = spanLabel(keys);
    $('#cal-range-sum', body).innerHTML = ready
      ? `<b>${esc(big)}</b> · ${esc(small)} · ${money(net, { decimals: false })} net`
      : sel
        ? 'Now tap the last day'
        : 'Tap the first day';
    const apply = $('#cal-apply', body);
    apply.disabled = !ready;
    apply.textContent = ready
      ? keys.length === 1
        ? 'Show this day'
        : `Show report for ${keys.length} days`
      : 'Pick two days';
  };
  const paint = () => {
    const y = Math.floor(view / 12);
    const m = view % 12;
    $('#cal-title', body).innerHTML = `${MONTHS[m]} <small>${y}</small>`;
    $('#cal-body', body).innerHTML = monthHtml(y, m);
    $('#cal-prev', body).disabled = view <= minM;
    $('#cal-next', body).disabled = view >= maxM;
    if (!canRange) $('#cal-today', body).hidden = selected === TODAY && view === maxM;
    mark();
    foot();
  };
  const finish = (a, b) => {
    hideSheet();
    if (a === b) onPick(a);
    else onRange(a <= b ? a : b, a <= b ? b : a);
  };

  $('#cal-prev', body).addEventListener('click', () => {
    view = Math.max(minM, view - 1);
    paint();
  });
  $('#cal-next', body).addEventListener('click', () => {
    view = Math.min(maxM, view + 1);
    paint();
  });
  $('#cal-today', body).addEventListener('click', () => {
    if (multi) {
      view = maxM;
      paint();
    } else {
      hideSheet();
      onPick(TODAY);
    }
  });

  if (canRange) {
    $('#cal-multi', body).addEventListener('click', () => {
      multi = !multi;
      sel = null;
      drag = null;
      mark();
      foot();
    });
    $('#cal-apply', body).addEventListener('click', () => {
      if (sel && sel.to) finish(sel.from, sel.to);
    });
  }

  /* a tap */
  $('#cal-body', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]');
    if (!b || b.disabled) return;
    if (quiet && b.dataset.day === quiet.day && performance.now() < quiet.until) return;
    const k = b.dataset.day;
    if (!multi) {
      hideSheet();
      onPick(k);
      return;
    }
    sel =
      !sel || sel.to
        ? { from: k, to: null }
        : k < sel.from
          ? { from: k, to: sel.from }
          : { from: sel.from, to: k };
    mark();
    foot();
  });

  /* press and drag across days, or hold a day to start a range (Reports only) */
  if (canRange) {
    const dayAt = (x, y) => {
      const el = document.elementFromPoint(x, y)?.closest('.cal-day');
      return el && !el.disabled ? el.dataset.day : null;
    };
    const end = () => {
      if (drag) clearTimeout(drag.timer);
      drag = null;
    };
    const area = $('#cal-body', body);
    area.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const k = dayAt(e.clientX, e.clientY);
      if (!k) return;
      drag = {
        anchor: k,
        cur: k,
        timer: setTimeout(() => {
          // held in place: start a range here; tap the last day next
          multi = true;
          sel = { from: k, to: null };
          held = true;
          navigator.vibrate?.(12);
          mark();
          foot();
        }, HOLD_MS),
      };
    });
    area.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const k = dayAt(e.clientX, e.clientY);
      if (!k || k === drag.cur) return;
      clearTimeout(drag.timer);
      drag.cur = k;
      mark();
    });
    area.addEventListener('pointerup', () => {
      if (!drag) return;
      const { anchor, cur } = drag;
      end();
      // the click the browser sends as the finger lifts is the end of a hold or a drag, not a tap
      if (held) quiet = { day: anchor, until: performance.now() + 150 };
      held = false;
      if (anchor !== cur) finish(anchor, cur);
    });
    area.addEventListener('pointercancel', () => {
      end();
      held = false;
      mark();
    });
  }

  paint();
}
