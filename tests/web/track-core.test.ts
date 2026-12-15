import { describe, expect, it } from 'vitest';
import { aggregate, isEmpty, normalisePath } from '../../web/lib/track-core';

const G = '11111111-1111-1111-1111-111111111111';
const src = { source: 'meta_ads', medium: 'paid_social', campaign: 'HL_Sales', adId: '9' };

describe('analytics roll-up', () => {
  it('folds events into one row per product and per source', () => {
    const b = aggregate([
      { t: 'page_view', path: '/products/x?utm_source=meta', session: 's1', newSession: true, ...src },
      { t: 'product_view', groupId: G, ...src },
      { t: 'product_dwell', groupId: G, seconds: 42 },
      { t: 'video', groupId: G, seconds: 6, started: true, completed: true },
      { t: 'color_click', groupId: G, color: 'Black' },
      { t: 'color_click', groupId: G, color: 'Black' },
      { t: 'size_click', groupId: G, size: 'M' },
      { t: 'add_to_bag', groupId: G, ...src },
      { t: 'search', term: ' Linen ', results: 0 },
      { t: 'heartbeat', session: 's1', path: '/products/x', source: 'meta_ads' },
    ]);
    expect(b.products).toEqual([{ group_id: G, views: 1, dwell_seconds: 42, video_plays: 1, video_seconds: 6, video_completes: 1,
      add_to_bag: 1, color_clicks: { Black: 2 }, size_clicks: { M: 1 } }]);
    expect(b.sources[0]).toMatchObject({ source: 'meta_ads', sessions: 1, pageviews: 1, product_views: 1, add_to_bag: 1 });
    expect(b.pages).toEqual([{ path: '/products/x', views: 1, dwell_seconds: 0, exits: 0 }]);
    expect(b.searches).toEqual([{ term: 'linen', searches: 1, zero_results: 1 }]);
    expect(b.live).toHaveLength(1);
  });

  it('ignores bad product ids and caps dwell time at 30 minutes', () => {
    const b = aggregate([
      { t: 'product_view', groupId: 'not-a-uuid', ...src },
      { t: 'product_dwell', groupId: G, seconds: 99999 },
    ]);
    expect(b.products).toHaveLength(1);
    expect(b.products[0].dwell_seconds).toBe(1800);
  });

  it('normalises paths and detects empty batches', () => {
    expect(normalisePath('/collections/chino/?x=1#top')).toBe('/collections/chino');
    expect(isEmpty(aggregate([]))).toBe(true);
  });
});
