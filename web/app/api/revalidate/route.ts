import { revalidateTag } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * The POS Website section calls this after publishing a product, editing media, a collection
 * or settings, so the cached catalogue refreshes on the next visit.
 * POST /api/revalidate  { "secret": "...", "tags": ["catalog"] }
 */
export async function POST(req: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  let body: { secret?: string; tags?: string[] } = {};
  try {
    body = await req.json();
  } catch {
    /* empty body */
  }
  if (!secret || body.secret !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const tags = Array.isArray(body.tags) && body.tags.length ? body.tags.slice(0, 20) : ['catalog'];
  for (const t of tags) revalidateTag(String(t).slice(0, 200), 'max');
  return NextResponse.json({ ok: true, tags });
}
