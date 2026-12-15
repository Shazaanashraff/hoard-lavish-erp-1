/* "Add to Home Screen".
   Chrome / Edge / Android fire `beforeinstallprompt`; we hold it and call prompt() from a real
   click so the browser shows its native install dialog. iOS Safari has no such event, so we show
   the manual steps instead. */

import { icon } from './ui.js';
import { openSheet, hideSheet, toast, $ } from './core.js';

let deferred = null;
const subs = new Set();
export const onInstallChange = (fn) => subs.add(fn);
const emit = () => subs.forEach((fn) => fn());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e;
  emit();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  hideSheet();
  toast('Hoard Lavish is on your home screen');
  emit();
});

export const canPrompt = () => !!deferred;
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Click handler for every "Add to Home Screen" button. */
export async function install() {
  if (deferred) {
    const evt = deferred;
    deferred = null;
    emit();
    evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === 'dismissed') toast('No problem — you can add it any time from Settings');
    return outcome;
  }
  showInstallHelp();
  return 'help';
}

const step = (n, html) =>
  `<div class="how-step"><span class="how-n">${n}</span><span>${html}</span></div>`;

export function showInstallHelp() {
  const ios = isIOS();
  const steps = ios
    ? step(1, `Tap the <b>Share</b> button ${icon('share', 'sm')} in Safari’s toolbar.`) +
      step(2, 'Scroll down and choose <b>Add to Home Screen</b>.') +
      step(3, 'Tap <b>Add</b>. Hoard Lavish opens full-screen from your home screen.')
    : step(1, 'Open your browser’s menu (the <b>⋮</b> or <b>⋯</b> button).') +
      step(2, 'Choose <b>Install app</b> or <b>Add to Home screen</b>.') +
      step(3, 'Confirm. Hoard Lavish opens full-screen from your home screen.');
  const body = openSheet({
    title: 'Add to Home Screen',
    html: `
      <div class="how-hero"><img src="icons/icon-192.png" alt="" width="64" height="64" />
        <div><b>Hoard Lavish</b><span class="muted">Opens like an app and works offline.</span></div></div>
      <div class="how-steps">${steps}</div>
      ${
        ios
          ? `<div class="note">${icon('info', 'sm')}<span>This only works in <b>Safari</b>. </span></div>`
          : `<div class="note">${icon('info', 'sm')}<span>Don’t see the option? Make sure you’re on the secure (https) address and not in a private window.</span></div>`
      }
      <button class="btn primary lg block" data-close-sheet>Got it</button>`,
  });
  $('[data-close-sheet]', body).addEventListener('click', hideSheet);
}

/** One-time nudge right after the first unlock (a real tap, so the browser allows prompt()). */
export function installOffer() {
  if (isStandalone()) return;
  const body = openSheet({
    title: 'Add to Home Screen',
    html: `
      <div class="how-hero"><img src="icons/icon-192.png" alt="" width="64" height="64" />
        <div><b>Keep Hoard Lavish one tap away</b><span class="muted">Full-screen, and works offline.</span></div></div>
      <button class="btn primary lg block" data-do-install>${icon('download', 'sm')}Add to Home Screen</button>
      <button class="btn ghost block" data-close-sheet>Not now</button>`,
  });
  $('[data-do-install]', body).addEventListener('click', async () => {
    hideSheet();
    await install();
  });
  $('[data-close-sheet]', body).addEventListener('click', hideSheet);
}
