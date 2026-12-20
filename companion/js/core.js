/* Shared app plumbing: UI state, toast, bottom-sheet, chart + segmented wiring.
   UI state only: sales data never goes in localStorage (it lives in IndexedDB, wiped on sign-out). */

import { TODAY } from './data.js';
import { esc, icon } from './ui.js';
import { indexChildren } from './motion.js';

/* ───────── device UI prefs (localStorage is allowed for these) ───────── */
const PREF_KEY = 'hl-companion-prefs';
const defaults = {
  simulateOffline: false,
  installDismissed: false,
  branch: 'all',
};
export const prefs = (() => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') };
  } catch {
    return { ...defaults };
  }
})();
export function savePrefs() {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  } catch {
    /* private mode — fine */
  }
}

/* ───────── in-memory view state ───────── */
export const state = {
  salesDay: TODAY,
  salesFilter: 'all',
  salesQuery: '',
  repRange: 'day',
  repDay: TODAY,
  repFrom: TODAY,
  repTo: TODAY,
  stockFilter: 'all',
  stockQuery: '',
};

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ───────── toast ───────── */
let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/** Web Share API with a clipboard fallback — the one "native" feature the companion leans on. */
export async function share(title, text) {
  try {
    if (navigator.share) {
      await navigator.share({ title, text });
      return;
    }
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard');
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Couldn’t share from here');
  }
}

/* ───────── segmented control ───────── */
export function wireSeg(seg, onChange) {
  if (!seg) return;
  const tabs = $$('[role=tab]', seg);
  tabs.forEach((b, i) =>
    b.addEventListener('click', () => {
      seg.style.setProperty('--i', i);
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t === b)));
      onChange(b.dataset.v);
    }),
  );
  seg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const cur = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    const next = tabs[(cur + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    next.click();
    next.focus();
  });
}

/* ───────── charts: tap / drag / arrow keys read a bar ───────── */
const charts = new Map();
export function registerChart(id, items, fmt, defaultHtml) {
  charts.set(id, { items, fmt, defaultHtml });
}
export function wireCharts(root) {
  $$('[data-chart]', root).forEach((el) => {
    const reg = charts.get(el.id);
    const out = $(`[data-readout="${el.id}"]`, root);
    if (!reg || !out) return;
    const bars = $$('.bar', el);
    let sel = -1;
    const set = (i) => {
      sel = i;
      el.classList.toggle('has-sel', i >= 0);
      bars.forEach((b, k) => b.classList.toggle('sel', k === i));
      out.innerHTML = i >= 0 ? reg.fmt(reg.items[i], i) : reg.defaultHtml;
    };
    const at = (x) => {
      const r = $('.bars', el).getBoundingClientRect();
      return Math.min(
        bars.length - 1,
        Math.max(0, Math.floor(((x - r.left) / r.width) * bars.length)),
      );
    };
    el.addEventListener('pointerdown', (e) => set(at(e.clientX)));
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || e.buttons) set(at(e.clientX));
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') set(-1);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') set(Math.min(bars.length - 1, sel + 1));
      else if (e.key === 'ArrowLeft') set(Math.max(0, sel < 0 ? bars.length - 1 : sel - 1));
      else if (e.key === 'Escape') set(-1);
      else return;
      e.preventDefault();
    });
    out.innerHTML = reg.defaultHtml;
  });
}

/* ───────── sheet: bottom sheet on phones, right-hand drawer on tablets+ ───────── */
let sheetOnClose = null;
let opener = null;
export function openSheet({ title, html, onClose }) {
  const sheet = $('#sheet');
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = html;
  $('#sheet-body').scrollTop = 0;
  indexChildren($('#sheet-body'));
  sheetOnClose = onClose || null;
  opener = document.activeElement;
  sheet.style.transform = '';
  sheet.classList.add('open');
  $('#scrim').classList.add('open');
  $('.frame').inert = true;
  $('#lock').inert = true;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => $('#sheet-close').focus({ preventScroll: true }));
  return $('#sheet-body');
}
export function hideSheet() {
  const sheet = $('#sheet');
  if (!sheet.classList.contains('open')) return;
  sheet.style.transform = '';
  sheet.classList.remove('open');
  $('#scrim').classList.remove('open');
  $('.frame').inert = false;
  $('#lock').inert = false;
  document.body.style.overflow = '';
  if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  opener = null;
}
export function requestClose() {
  if (sheetOnClose) sheetOnClose();
  else hideSheet();
}
export function initSheet() {
  $('#sheet-close').addEventListener('click', requestClose);
  $('#scrim').addEventListener('click', requestClose);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#sheet').classList.contains('open')) requestClose();
  });

  // swipe down to dismiss (phones only)
  const sheet = $('#sheet');
  let startY = 0;
  let dy = 0;
  let dragging = false;
  const handle = (e) => e.target.closest('.sheet-grab, .sheet-head') && !e.target.closest('button');
  sheet.addEventListener('pointerdown', (e) => {
    if (innerWidth >= 768 || !handle(e)) return;
    dragging = true;
    startY = e.clientY;
    dy = 0;
    sheet.style.transition = 'none';
    sheet.setPointerCapture(e.pointerId);
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dy = Math.max(0, e.clientY - startY);
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    sheet.style.transition = '';
    if (dy > 110) requestClose();
    else sheet.style.transform = '';
  };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);
}

export const rowIcon = (name) => `<span class="row-icon">${icon(name)}</span>`;
export { esc };
