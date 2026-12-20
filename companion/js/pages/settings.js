import { SHOP, META, BRANCHES, VIEW, branchName } from '../data.js';
import { userEmail } from '../auth.js';
import { icon, esc, time } from '../ui.js';
import { isStandalone } from '../install.js';

const initials = () => (userEmail() || 'hl').slice(0, 2).toUpperCase();

export const APP_VERSION = '1.0.0';

/** "Add to Home Screen" card. `compact` is the dismissible nudge on Today. */
export function installCard({ compact = false } = {}) {
  if (isStandalone()) {
    return compact
      ? ''
      : `<div class="card install" style="background:var(--success-tint)"><div style="display:flex;gap:10px;align-items:center;color:var(--success-text);font-weight:600">${icon('check')}Installed on this device</div></div>`;
  }
  if (compact) {
    return `<section class="card install compact">
      <span class="row-icon" style="background:var(--brand-red);color:var(--on-brand)">${icon('download')}</span>
      <div class="row-main"><span class="row-title">Add to Home Screen</span><span class="row-sub">Full-screen, works offline</span></div>
      <button class="btn primary" data-install style="min-height:44px;padding:0 18px">Add</button>
      <button class="icon-btn" data-dismiss="installDismissed" aria-label="Dismiss" style="background:transparent">${icon('close', 'sm')}</button>
    </section>`;
  }
  return `<section class="card install">
    <div style="display:flex;gap:14px;align-items:flex-start">
      <span class="row-icon" style="background:var(--brand-red);color:var(--on-brand)">${icon('download')}</span>
      <div class="row-main"><span class="row-title">Add Hoard Lavish to your home screen</span>
        <span class="row-sub">Opens full-screen like an app and works offline.</span></div>
    </div>
    <button class="btn primary lg block" data-install>${icon('download', 'sm')}Add to Home Screen</button>
  </section>`;
}

export function render() {
  const offline = !navigator.onLine;
  const cached = META.source === 'cached';
  const last = META.lastBill;
  const sync = `<section class="card flush">
        <div class="card-head"><h2 class="h-panel">Sync &amp; offline</h2></div>
        <div class="list">
          <div class="row"><span class="row-icon">${icon(offline || cached ? 'wifiOff' : 'refresh')}</span>
            <span class="row-main"><span class="row-title">${offline ? 'Offline' : cached ? 'Showing saved data' : 'Up to date'}</span><span class="row-sub">${META.savedAt ? `Data as of ${time(META.savedAt)}` : 'Not loaded yet'} · last 120 days saved on this phone</span></span>
            <button class="btn ghost" id="refresh-now" style="min-height:44px;padding:0 16px">Refresh</button></div>
          <div class="row"><span class="row-icon">${icon('store')}</span>
            <span class="row-main"><span class="row-title">Last sale received</span><span class="row-sub">${last ? `${esc(last.no)} · ${esc(last.branchName)} · ${new Date(last.at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(last.at)}` : 'No sales have reached the database yet'}</span></span></div>
          ${META.missing.length ? `<div class="row"><span class="row-icon" style="background:var(--warning-tint);color:var(--warning-text)">${icon('alert')}</span><span class="row-main"><span class="row-title">Some data couldn’t be read</span><span class="row-sub">${esc(META.missing.join(', '))}</span></span></div>` : ''}
        </div>
      </section>`;
  const branches = `<section class="card flush">
      <div class="card-head"><h2 class="h-panel">Branches</h2></div>
      <div class="list">${BRANCHES.map(
        (b) => `<div class="row"><span class="row-icon">${icon('store')}</span>
          <span class="row-main"><span class="row-title">${esc(b.name)}</span><span class="row-sub">${esc([b.address, b.phone].filter(Boolean).join(' · ') || 'No address set')}</span></span></div>`,
      ).join('')}</div>
      <div class="note" style="margin:0 var(--card-pad,16px) var(--card-pad,16px)">${icon('info', 'sm')}<span>Now showing: <b>${esc(branchName(VIEW.branch))}</b>. Change it with the button at the top.</span></div>
    </section>`;
  return `<section class="page">
    <header class="page-head"><div><h1>Settings</h1><p class="sub">This device</p></div></header>

    <section class="card"><div class="profile">
      <span class="avatar">${esc(initials())}</span>
      <div class="row-main"><span class="row-title" style="font-size:17px">Signed in</span><span class="row-sub trunc">${esc(userEmail())} · read-only</span></div>
      <button class="btn ghost" id="sign-out">${icon('lock', 'sm')}Sign out</button></div></section>

    ${installCard()}

    <div class="two">${sync}${branches}</div>

    <section class="card flush">
      <div class="card-head"><h2 class="h-panel">Shop</h2></div>
      <dl class="dl" style="margin:0;padding:0 var(--card-pad, 16px) 8px">
        <div><dt>Name</dt><dd>${esc(SHOP.name)}</dd></div>
        <div><dt>Tax</dt><dd>${SHOP.taxRate}%</dd></div>
        <div><dt>Currency</dt><dd>LKR</dd></div>
      </dl>
    </section>
    <div class="note">${icon('lock', 'sm')}<span>This app can only read. Sales, prices, stock and settings are changed in the Hoard Lavish POS, and the database refuses any change from this login.</span></div>
    <p class="foot-note">Hoard Lavish owner view ${esc(APP_VERSION)}</p>
  </section>`;
}

export function mount(root, ctx) {
  root.addEventListener('click', onClick);
  function onClick(e) {
    if (e.target.closest('#sign-out')) ctx.signOut();
    if (e.target.closest('#refresh-now')) ctx.refresh(true);
  }
  return () => root.removeEventListener('click', onClick);
}
