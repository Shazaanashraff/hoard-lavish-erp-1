import { icon, skeletons, esc, time } from './ui.js';
import { prefs, savePrefs, state, $, $$, initSheet, openSheet, hideSheet, toast } from './core.js';
import { install, installOffer, isStandalone } from './install.js';
import { afterMount, setDirection, initMotion } from './motion.js';
import { isSignedIn, signIn, signOut, userEmail, AuthError } from './auth.js';
import {
  fetchRaw,
  applyRaw,
  plan,
  META,
  BRANCHES,
  VIEW,
  setBranch,
  branchName,
  defaultDay,
} from './data.js';
import { saveSnapshot, loadSnapshot, clearSnapshot } from './cache.js';
import * as today from './pages/today.js';
import * as sales from './pages/sales.js';
import * as reports from './pages/reports.js';
import * as stock from './pages/stock.js';
import * as settings from './pages/settings.js';

const PAGES = { today, sales, reports, stock, settings };
const NAV = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'sales', label: 'Sales', icon: 'sales' },
  { id: 'reports', label: 'Reports', icon: 'reports' },
  { id: 'stock', label: 'Stock', icon: 'box' },
];
const SHEETS = {
  sales: (p, close) => sales.openBill(p, close),
  stock: (p, close) => stock.openProduct(p, close),
};

// ?embed=1: no first-run prompts and no service worker (used for automated screenshots)
const PARAMS = new URLSearchParams(location.search);
const EMBED = PARAMS.has('embed');
const view = $('#view');
let cur = { page: null, param: null, cleanup: null, sheetNav: false };

/* ───────── nav ───────── */
$('#tabbar').innerHTML = NAV.map(
  (n) =>
    `<a class="tab" href="#/${n.id}" data-nav="${n.id}"><span class="pill">${icon(n.icon)}</span>${n.label}</a>`,
).join('');
$('#rail-nav').innerHTML = NAV.map(
  (n) => `<a href="#/${n.id}" data-nav="${n.id}">${icon(n.icon)}${n.label}</a>`,
).join('');
$('#rail-settings').innerHTML = `${icon('home2')}Settings`;
$('#rail-settings').dataset.nav = 'settings';
const setNav = (page) =>
  $$('[data-nav]').forEach((a) =>
    a.dataset.nav === page
      ? a.setAttribute('aria-current', 'page')
      : a.removeAttribute('aria-current'),
  );

/* ───────── page mounting ───────── */
const ctx = {
  rerender() {
    mount(cur.page, { still: true });
  },
  syncOffline,
  signOut: doSignOut,
  refresh: (manual) => refresh({ manual }),
  refreshStock: () => refresh({ wantStock: true }),
};

function mount(page, { still = false } = {}) {
  cur.cleanup?.();
  const mod = PAGES[page];
  view.innerHTML = mod.render();
  if (still) $('.page', view)?.classList.add('still');
  cur.cleanup = mod.mount?.(view, ctx) || null;
  afterMount(view, page, { still });
}

function parse() {
  const [page, param] = location.hash.replace(/^#\/?/, '').split('/');
  return { page: PAGES[page] ? page : 'today', param: param ? decodeURIComponent(param) : null };
}

function route() {
  const { page, param } = parse();
  const prev = { ...cur };
  if (page !== cur.page) {
    setDirection(cur.page, page);
    mount(page);
    window.scrollTo(0, 0);
    document.title = `${page[0].toUpperCase() + page.slice(1)} · Hoard Lavish`;
  }
  cur.page = page;
  cur.sheetNav = !!param && prev.page === page && !prev.param;
  cur.param = param;
  setNav(page);

  if (param && SHEETS[page]) SHEETS[page](param, closeSheetRoute);
  else hideSheet();
}
function closeSheetRoute() {
  if (cur.sheetNav) history.back();
  else location.replace(`#/${cur.page}`);
}
addEventListener('hashchange', route);

/* ───────── branch picker ───────── */
function paintBranch() {
  $('#branch-btn').innerHTML = `${icon('store', 'sm')}<span>${esc(branchName(VIEW.branch))}</span>`;
}
function openBranches() {
  const opts = [{ id: 'all', name: 'All branches' }, ...BRANCHES];
  const body = openSheet({
    title: 'Branch',
    html: `<div class="card flush" style="box-shadow:none"><div class="list">${opts
      .map(
        (b) => `<button class="row" data-branch="${b.id}" style="width:100%;text-align:left;background:none;border:0">
          <span class="row-icon">${icon('store')}</span>
          <span class="row-main"><span class="row-title">${esc(b.name)}</span>${b.address ? `<span class="row-sub">${esc(b.address)}</span>` : ''}</span>
          ${VIEW.branch === b.id ? icon('check') : ''}</button>`,
      )
      .join('')}</div></div>
      <div class="note">${icon('info', 'sm')}<span>Sales, reports and stock show the branch you pick here.</span></div>`,
  });
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-branch]');
    if (!b) return;
    setBranch(b.dataset.branch);
    prefs.branch = VIEW.branch;
    savePrefs();
    paintBranch();
    hideSheet();
    state.salesDay = defaultDay();
    mount(cur.page, { still: true });
  });
}
$('#branch-btn').addEventListener('click', openBranches);

/* ───────── offline / sync state ───────── */
function syncOffline() {
  const off = !navigator.onLine;
  const stale = META.source === 'cached';
  const chip = $('#sync-chip');
  chip.classList.toggle('offline', off);
  chip.classList.toggle('stale', stale && !off);
  $('#sync-text').textContent = off ? 'Offline' : stale ? 'Saved' : 'Live';
  $('#banners').innerHTML =
    (off || stale) && META.savedAt
      ? `<div class="banner" role="status">${icon('wifiOff')}<span><b>${off ? 'You’re offline.' : 'Can’t reach the shop’s database.'}</b> Showing what was saved at ${time(META.savedAt)}. New sales appear when you’re back online.</span></div>`
      : '';
}
addEventListener('online', () => {
  syncOffline();
  refresh();
});
addEventListener('offline', syncOffline);

/* ───────── sign-in ───────── */
const lockEl = $('#lock');
function showLogin(message = '') {
  lockEl.hidden = false;
  $('#frame').hidden = true;
  $('#login-err').textContent = message;
  hideSheet();
}
function showApp() {
  $('#frame').hidden = false;
  lockEl.classList.add('leaving');
  setTimeout(() => {
    lockEl.hidden = true;
    lockEl.classList.remove('leaving');
  }, 220);
  $('#avatar').textContent = (userEmail() || '·').slice(0, 2).toUpperCase();
}
$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#login-email').value.trim();
  const password = $('#login-password').value;
  const btn = $('#login-btn');
  if (!email || !password) return ($('#login-err').textContent = 'Enter your email and password.');
  btn.disabled = true;
  btn.textContent = 'Signing in…';
  $('#login-err').textContent = '';
  try {
    await signIn(email, password);
    $('#login-password').value = '';
    showApp();
    await startData();
    if (!EMBED && !prefs.installOffered && !isStandalone()) {
      prefs.installOffered = true;
      savePrefs();
      setTimeout(installOffer, 600);
    }
  } catch (err) {
    $('#login-err').textContent =
      err instanceof AuthError ? err.message : 'Something went wrong. Try again.';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign in';
  }
});
async function doSignOut() {
  signOut();
  await clearSnapshot();
  location.hash = '';
  location.reload();
}

/* ───────── data: saved snapshot first, then Supabase ───────── */
let raw = null;
let refreshing = false;
let lastSig = '';
let started = false;
const signature = (r) =>
  [
    (r.sales || []).length,
    ((r.sales || [])[0] || {}).id,
    (r.exchanges || []).length,
    (r.expenses || []).length,
    r.stockAt,
  ].join('|');

async function startData() {
  view.innerHTML = `<section class="page">${skeletons(48, 200, 96)}</section>`;
  const snap = await loadSnapshot();
  if (snap) {
    raw = snap.raw;
    applyRaw(raw, snap.savedAt);
    META.source = 'cached';
    lastSig = signature(raw);
    begin();
  }
  await refresh({ first: !snap });
}

function begin() {
  if (started) return;
  started = true;
  setBranch(prefs.branch || 'all');
  paintBranch();
  state.salesDay = defaultDay();
  state.repDay = defaultDay();
  route();
  if (PARAMS.get('open') === 'install') installOffer();
}

async function refresh({ manual = false, first = false, wantStock = false } = {}) {
  if (refreshing || !isSignedIn()) return;
  refreshing = true;
  $('#sync-chip').classList.add('syncing');
  try {
    const next = await fetchRaw(raw, plan(raw, { manual, wantStock }));
    const sig = signature(next);
    raw = next;
    applyRaw(raw);
    META.source = 'live';
    saveSnapshot(raw);
    if (!started) begin();
    else {
      paintBranch();
      if (sig !== lastSig && !$('#sheet').classList.contains('open')) mount(cur.page, { still: true });
    }
    lastSig = sig;
    if (manual) toast('Up to date');
  } catch (err) {
    if (err instanceof AuthError && err.code === 'signed-out') {
      signOut();
      showLogin(err.message);
    } else if (first && !started) {
      const denied = err && (err.status === 401 || err.status === 403);
      view.innerHTML = `<section class="page"><div class="card load-error"><h2 class="h-panel">Couldn’t load the shop’s sales</h2>
        <p class="muted">${
          !navigator.onLine
            ? 'You’re offline and nothing is saved on this phone yet.'
            : denied
              ? 'This login isn’t registered as an owner view yet. Ask whoever set up the tills to register it.'
              : 'The shop’s database didn’t answer as expected.'
        }</p>
        <button class="btn primary" id="retry">Try again</button></div></section>`;
      $('#retry').addEventListener('click', () => startData());
    } else {
      META.source = 'cached';
      if (manual) toast('Couldn’t refresh, showing saved data');
    }
  } finally {
    refreshing = false;
    $('#sync-chip').classList.remove('syncing');
    syncOffline();
  }
}
// every 2 minutes while on screen (a partial read: yesterday + today), and on coming back
setInterval(() => document.visibilityState === 'visible' && refresh(), 120000);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh());

document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-install]')) return install();
  const dismiss = e.target.closest('[data-dismiss]');
  if (dismiss) {
    prefs[dismiss.dataset.dismiss] = true;
    savePrefs();
    return dismiss.closest('.card')?.remove();
  }
});

/* ───────── boot ───────── */
initSheet();
initMotion({ refresh: () => refresh({ manual: true }) });
syncOffline();
if (isSignedIn()) {
  lockEl.hidden = true;
  showApp();
  startData();
} else {
  showLogin();
}

if (!EMBED && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const register = () => navigator.serviceWorker.register('sw.js').catch(() => {});
  if (document.readyState === 'complete') register();
  else addEventListener('load', register);
}
export { toast };
