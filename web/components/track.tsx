'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { chooseLastTouch, classifyTouch, type Touch } from '@/lib/attribution';

/**
 * First-party analytics: tiny batches to /api/track (sendBeacon), folded into daily totals on the server.
 * Nothing personal is sent: no phone, no name, no IP is stored. Where a visit came from is kept in
 * localStorage (7-day last-touch rule) and copied onto an order when one is placed.
 */
type Ev = Record<string, unknown>;
const TOUCH_KEY = 'hl_touch_v1';
const SESSION_KEY = 'hl_sid_v1';
let queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function currentTouch(): Touch {
  try {
    const prev = JSON.parse(localStorage.getItem(TOUCH_KEY) ?? 'null') as Touch | null;
    return prev ?? classifyTouch(location.href, document.referrer);
  } catch {
    return classifyTouch(location.href, document.referrer);
  }
}

function attr() {
  const t = currentTouch();
  return { source: t.source, medium: t.medium, campaign: t.campaign, adId: t.adId };
}

function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!queue.length) return;
  const body = JSON.stringify({ events: queue });
  queue = [];
  try {
    if (!navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }))) {
      void fetch('/api/track', { method: 'POST', body, keepalive: true });
    }
  } catch { /* analytics must never break the shop */ }
}

export function track(event: Ev) {
  queue.push(event);
  if (queue.length >= 20) flush();
  else if (!timer) timer = setTimeout(flush, 4000);
}

export const trackWithAttribution = (event: Ev) => track({ ...event, ...attr() });

export function Tracker() {
  const pathname = usePathname();

  useEffect(() => {
    try {
      const next = chooseLastTouch(
        JSON.parse(localStorage.getItem(TOUCH_KEY) ?? 'null') as Touch | null,
        classifyTouch(location.href, document.referrer),
      );
      localStorage.setItem(TOUCH_KEY, JSON.stringify(next));
    } catch { /* ignore */ }
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  useEffect(() => {
    let sid = '';
    let isNew = false;
    try {
      sid = sessionStorage.getItem(SESSION_KEY) ?? '';
      if (!sid) { sid = crypto.randomUUID(); sessionStorage.setItem(SESSION_KEY, sid); isNew = true; }
    } catch { sid = 'anon'; }
    trackWithAttribution({ t: 'page_view', path: pathname, session: sid, newSession: isNew });
  }, [pathname]);

  return null;
}
