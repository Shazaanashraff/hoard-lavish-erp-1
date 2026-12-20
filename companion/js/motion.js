/* Motion helpers: figures count up when a page opens, a figure that changed on a refresh is
   highlighted once, pull down to refresh, a light tap on navigation, and a direction for page
   changes. Styles live in css/motion.css. All of it is off for prefers-reduced-motion, and nothing
   here touches the data: it only changes how the numbers appear on screen. */

import { icon } from './ui.js';

const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => reducedQuery.matches;

const ORDER = ['today', 'sales', 'reports', 'stock', 'settings'];

/** Which side the next page slides in from (left to right along the tab order). */
export function setDirection(prev, next) {
  const a = ORDER.indexOf(prev);
  const b = ORDER.indexOf(next);
  const x = a < 0 || b < 0 || a === b ? 0 : b > a ? 18 : -18;
  document.documentElement.style.setProperty('--enter-x', `${x}px`);
}

/** Give each child an --i so CSS can stagger them. */
export function indexChildren(parent) {
  if (!parent) return;
  [...parent.children].forEach((c, i) => c.style.setProperty('--i', i));
}

/* ───────── count-up ───────── */

const NUM = /\d[\d,]*(?:\.\d+)?/g;
const COUNT = '.hero-total, .kpi-value, .leg-amt, .dl dd, .stat-value';
const ease = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

function format(token, value) {
  const decimals = token.includes('.') ? token.length - token.indexOf('.') - 1 : 0;
  if (token.includes(',')) {
    return value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  const fixed = value.toFixed(decimals);
  // keep leading zeros, e.g. the "05" in ".05"
  return /^0\d/.test(token) && !decimals ? fixed.padStart(token.length, '0') : fixed;
}

/** Split an element's text into plain strings and numbers, so only the digits are animated. */
function plan(el) {
  const out = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = node.nodeValue;
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(NUM)) {
      parts.push({ s: text.slice(last, m.index) });
      parts.push({ n: Number(m[0].replace(/,/g, '')), t: m[0] });
      last = m.index + m[0].length;
    }
    if (!parts.length) continue;
    parts.push({ s: text.slice(last) });
    out.push({ node, parts, final: text });
  }
  return out;
}

function paint(items, k) {
  for (const it of items) {
    it.node.nodeValue = it.parts.map((p) => ('s' in p ? p.s : format(p.t, p.n * k))).join('');
  }
}

function countUp(el, duration = 700) {
  const items = el._motionPlan || plan(el);
  if (!items.length) return;
  let start = 0;
  const frame = (now) => {
    if (!el.isConnected) return;
    if (!start) start = now;
    const t = Math.min(1, (now - start) / duration);
    paint(items, ease(t));
    if (t < 1) requestAnimationFrame(frame);
    else for (const it of items) it.node.nodeValue = it.final; // end on the exact original text
  };
  requestAnimationFrame(frame);
}

const seen = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          seen.unobserve(e.target);
          countUp(e.target);
        }
      },
      { threshold: 0.4 },
    )
  : null;

/* ───────── "this figure changed" ───────── */

const lastText = new Map();

function flagChanges(root, page) {
  root.querySelectorAll(COUNT).forEach((el, i) => {
    const key = `${page}:${i}`;
    const now = el.textContent.trim();
    const before = lastText.get(key);
    lastText.set(key, now);
    if (before !== undefined && before !== now) {
      el.classList.add('changed');
      setTimeout(() => el.classList.remove('changed'), 1500);
    }
  });
}

/**
 * Called by app.js after every page render.
 * still = true: a re-render with fresh data (no entrance), so highlight what changed.
 * still = false: a page just opened, so index the stagger and count the figures up.
 */
export function afterMount(root, page, { still = false } = {}) {
  if (!root) return;
  if (still) {
    flagChanges(root, page);
    return;
  }
  root.querySelectorAll('.kpis, .two, .list').forEach(indexChildren);
  root.querySelectorAll('.hbars').forEach((h) => {
    [...h.children].forEach((c, i) => c.querySelector('.hbar-track i')?.style.setProperty('--i', i));
  });
  root.querySelectorAll('.stack').forEach(indexChildren);

  // remember the starting values so the next refresh can tell what moved
  root.querySelectorAll(COUNT).forEach((el, i) => lastText.set(`${page}:${i}`, el.textContent.trim()));

  if (reduced()) return;
  const targets = [...root.querySelectorAll(COUNT)].slice(0, 14);
  for (const el of targets) {
    if (el.dataset.noCount !== undefined) continue;
    const items = plan(el);
    if (!items.length) continue;
    el._motionPlan = items; // keeps the real text, so the count ends on it exactly
    paint(items, 0); // start from zero so the final figure doesn't flash first
    if (seen) seen.observe(el);
    else countUp(el);
  }
}

/* ───────── touch feel ───────── */

function tap() {
  if (!reduced() && navigator.vibrate) navigator.vibrate(6);
}

function pullToRefresh(refresh) {
  const el = document.createElement('div');
  el.className = 'ptr';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = icon('refresh');
  document.body.append(el);

  const THRESH = 72;
  let startY = 0;
  let startX = 0;
  let tracking = false;
  let pulling = false;
  let dist = 0;
  let busy = false;

  const blocked = () =>
    busy || reduced() || document.body.style.overflow === 'hidden' || !document.querySelector('#lock')?.hidden;

  addEventListener(
    'touchstart',
    (e) => {
      if (blocked() || e.touches.length !== 1 || scrollY > 0) return;
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
      tracking = true;
      pulling = false;
      dist = 0;
      el.classList.remove('release');
    },
    { passive: true },
  );

  addEventListener(
    'touchmove',
    (e) => {
      if (!tracking) return;
      const dy = e.touches[0].clientY - startY;
      const dx = e.touches[0].clientX - startX;
      if (!pulling) {
        if (dy > 10 && dy > Math.abs(dx) * 1.5 && scrollY <= 0) pulling = true;
        else if (dy < -6 || Math.abs(dx) > Math.abs(dy)) {
          tracking = false;
          return;
        } else return;
      }
      dist = Math.min(110, dy * 0.5); // the further you pull, the heavier it gets
      const p = Math.min(1, dist / THRESH);
      el.style.setProperty('--pull', `${dist}px`);
      el.style.setProperty('--ptr-scale', String(0.6 + p * 0.4));
      el.style.opacity = String(p);
      el.classList.toggle('ready', dist >= THRESH);
    },
    { passive: true },
  );

  const reset = () => {
    el.classList.remove('loading', 'ready');
    el.classList.add('release');
    el.style.opacity = '0';
    el.style.setProperty('--pull', '0px');
    el.style.setProperty('--ptr-scale', '0.6');
  };

  const end = async () => {
    if (!tracking) return;
    tracking = false;
    if (!pulling) return;
    pulling = false;
    if (dist >= THRESH) {
      busy = true;
      el.classList.remove('ready');
      el.classList.add('loading');
      el.style.opacity = '';
      tap();
      try {
        await Promise.all([refresh(), new Promise((r) => setTimeout(r, 650))]);
      } finally {
        busy = false;
        reset();
      }
    } else reset();
  };
  addEventListener('touchend', end, { passive: true });
  addEventListener('touchcancel', end, { passive: true });
}

/** Wire the global touch behaviour once. refresh: () => Promise, re-reads the data. */
export function initMotion({ refresh } = {}) {
  document.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('.tab, .rail a, .seg button, .branch-btn')) tap();
    },
    { passive: true },
  );
  if (refresh) pullToRefresh(refresh);
}
