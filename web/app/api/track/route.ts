import { NextResponse, type NextRequest } from 'next/server';
import { db, isDbConfigured } from '@/lib/supabase-server';
import { aggregate, isEmpty, type TrackEvent } from '@/lib/track-core';

/**
 * First-party analytics endpoint. The browser tracker sends batches (navigator.sendBeacon);
 * we fold them into daily roll-ups and make one RPC call. Always answers 204 so a tracking
 * problem never shows up to a shopper.
 */
export async function POST(req: NextRequest) {
  try {
    const text = await req.text();
    if (text.length > 64_000) return new NextResponse(null, { status: 204 });
    const body = JSON.parse(text) as { events?: TrackEvent[] };
    const batch = aggregate(Array.isArray(body.events) ? body.events : []);
    if (!isEmpty(batch) && isDbConfigured()) {
      await db().rpc('fn_analytics_ingest', { p_batch: batch });
    }
  } catch {
    /* swallow: analytics must never break the shop */
  }
  return new NextResponse(null, { status: 204 });
}
