import { revalidateTag } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * The POS Website section calls this after publishing a product, editing media, a collection
 * or settings, so the cached catalogue refreshes on the next visit.
 * POST /api/revalidate  { "secret": "...", "tags": ["catalog"] }
 *
 * The POS runs in its own origin (desktop app), so the browser asks permission first (CORS). The shared
 * secret is what protects this route, not the origin.
 */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  let body: { secret?: string; tags?: string[] } = {};
  try {
    body = await req.json();
  } catch {
    /* empty body */
  }
  if (!secret || body.secret !== secret) {
    return NextResponse.json({ ok: false }, { status: 401, headers: CORS });
  }
  const tags = Array.isArray(body.tags) && body.tags.length ? body.tags.slice(0, 20) : ['catalog'];
  for (const t of tags) revalidateTag(String(t).slice(0, 200), 'max');
  return NextResponse.json({ ok: true, tags }, { headers: CORS });
}
