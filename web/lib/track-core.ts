/**
 * Browser events → one daily roll-up batch for fn_analytics_ingest (migration 025).
 * Raw events are never stored (Supabase Free: 500 MB database, small egress allowance).
 */

export type TrackEvent =
  | { t: 'page_view'; path: string; session: string; newSession?: boolean; source: string; medium: string; campaign: string; adId: string }
  | { t: 'page_dwell'; path: string; seconds: number; exit?: boolean; source: string; medium: string; campaign: string; adId: string }
  | { t: 'product_view'; groupId: string; source: string; medium: string; campaign: string; adId: string }
  | { t: 'product_dwell'; groupId: string; seconds: number }
  | { t: 'video'; groupId: string; seconds: number; started?: boolean; completed?: boolean }
  | { t: 'color_click'; groupId: string; color: string }
  | { t: 'size_click'; groupId: string; size: string }
  | { t: 'add_to_bag'; groupId: string; source: string; medium: string; campaign: string; adId: string }
  | { t: 'checkout_start'; source: string; medium: string; campaign: string; adId: string }
  | { t: 'search'; term: string; results: number }
  | { t: 'heartbeat'; session: string; path: string; source: string };

interface ProductAgg {
  group_id: string; views: number; dwell_seconds: number; video_plays: number; video_seconds: number;
  video_completes: number; add_to_bag: number; color_clicks: Record<string, number>; size_clicks: Record<string, number>;
}
interface SourceAgg {
  source: string; medium: string; campaign: string; ad_id: string; sessions: number; pageviews: number;
  engaged_seconds: number; product_views: number; add_to_bag: number; checkouts: number;
}

export interface IngestBatch {
  day?: string;
  products: ProductAgg[];
  sources: SourceAgg[];
  pages: { path: string; views: number; dwell_seconds: number; exits: number }[];
  searches: { term: string; searches: number; zero_results: number }[];
  live: { session_id: string; path: string; source: string }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SECONDS = 1800; // one event can't claim more than 30 minutes (tabs left open)
const clampSec = (n: unknown) => Math.max(0, Math.min(MAX_SECONDS, Math.round(Number(n) || 0)));
const short = (s: unknown, n: number) => String(s ?? '').slice(0, n);

/** Strip query strings and ids we don't want as separate rows. */
export function normalisePath(p: string): string {
  const path = short(p, 200).split('?')[0].split('#')[0] || '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : '/';
}

export function aggregate(events: TrackEvent[], maxEvents = 500): IngestBatch {
  const products = new Map<string, ProductAgg>();
  const sources = new Map<string, SourceAgg>();
  const pages = new Map<string, { path: string; views: number; dwell_seconds: number; exits: number }>();
  const searches = new Map<string, { term: string; searches: number; zero_results: number }>();
  const live = new Map<string, { session_id: string; path: string; source: string }>();

  const prod = (id: string): ProductAgg | null => {
    if (!UUID.test(id)) return null;
    let p = products.get(id);
    if (!p) {
      p = { group_id: id, views: 0, dwell_seconds: 0, video_plays: 0, video_seconds: 0, video_completes: 0, add_to_bag: 0, color_clicks: {}, size_clicks: {} };
      products.set(id, p);
    }
    return p;
  };
  const src = (e: { source: string; medium: string; campaign: string; adId: string }): SourceAgg => {
    const k = [e.source, e.medium, e.campaign, e.adId].map(x => short(x, 160)).join('|');
    let s = sources.get(k);
    if (!s) {
      s = { source: short(e.source, 80) || 'direct', medium: short(e.medium, 80), campaign: short(e.campaign, 160), ad_id: short(e.adId, 80),
            sessions: 0, pageviews: 0, engaged_seconds: 0, product_views: 0, add_to_bag: 0, checkouts: 0 };
      sources.set(k, s);
    }
    return s;
  };
  const page = (p: string) => {
    const path = normalisePath(p);
    let r = pages.get(path);
    if (!r) { r = { path, views: 0, dwell_seconds: 0, exits: 0 }; pages.set(path, r); }
    return r;
  };

  for (const e of events.slice(0, maxEvents)) {
    switch (e?.t) {
      case 'page_view': {
        const s = src(e); s.pageviews++; if (e.newSession) s.sessions++;
        page(e.path).views++;
        break;
      }
      case 'page_dwell': {
        const sec = clampSec(e.seconds);
        const r = page(e.path); r.dwell_seconds += sec; if (e.exit) r.exits++;
        src(e).engaged_seconds += sec;
        break;
      }
      case 'product_view': { const p = prod(e.groupId); if (p) { p.views++; src(e).product_views++; } break; }
      case 'product_dwell': { const p = prod(e.groupId); if (p) p.dwell_seconds += clampSec(e.seconds); break; }
      case 'video': {
        const p = prod(e.groupId);
        if (p) { p.video_seconds += clampSec(e.seconds); if (e.started) p.video_plays++; if (e.completed) p.video_completes++; }
        break;
      }
      case 'color_click': { const p = prod(e.groupId); const c = short(e.color, 40); if (p && c) p.color_clicks[c] = (p.color_clicks[c] ?? 0) + 1; break; }
      case 'size_click': { const p = prod(e.groupId); const z = short(e.size, 20); if (p && z) p.size_clicks[z] = (p.size_clicks[z] ?? 0) + 1; break; }
      case 'add_to_bag': { const p = prod(e.groupId); if (p) { p.add_to_bag++; src(e).add_to_bag++; } break; }
      case 'checkout_start': src(e).checkouts++; break;
      case 'search': {
        const term = short(e.term, 100).trim().toLowerCase();
        if (!term) break;
        const r = searches.get(term) ?? { term, searches: 0, zero_results: 0 };
        r.searches++; if (Number(e.results) === 0) r.zero_results++;
        searches.set(term, r);
        break;
      }
      case 'heartbeat': {
        const id = short(e.session, 64);
        if (id) live.set(id, { session_id: id, path: normalisePath(e.path), source: short(e.source, 80) });
        break;
      }
      default:
        break;
    }
  }

  return {
    products: [...products.values()],
    sources: [...sources.values()],
    pages: [...pages.values()],
    searches: [...searches.values()],
    live: [...live.values()],
  };
}

export function isEmpty(b: IngestBatch): boolean {
  return !b.products.length && !b.sources.length && !b.pages.length && !b.searches.length && !b.live.length;
}
