import { randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { planUpload, publicUrlFor, uploadFolder } from '@/lib/media-core';
import { presignPut, r2Config } from '@/lib/r2';

/**
 * The POS asks for a link to upload one banner image or video straight to R2.
 * POST /api/media/sign  { secret, contentType, size, folder? }   (folder: hero, products or categories; default hero)
 *  →  { ok, uploadUrl, publicUrl, kind }
 *
 * Guarded by the same shared secret as /api/revalidate (web_settings.revalidate_secret in the POS). The POS runs
 * in its own origin, hence CORS. Nothing is written until the POS uses the returned link.
 */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: CORS });

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

function sameSecret(given: unknown, expected: string): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET;
  let body: { secret?: unknown; contentType?: unknown; size?: unknown; folder?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    /* empty body */
  }
  if (!secret || !sameSecret(body.secret, secret)) return json({ ok: false, error: 'Not allowed.' }, 401);

  const cfg = r2Config();
  if (!cfg) {
    return json({
      ok: false,
      code: 'R2_NOT_CONFIGURED',
      error: 'Uploads are not set up on the website yet (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL). You can paste a link to a file instead.',
    }, 503);
  }

  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const plan = planUpload({ contentType: body.contentType, size: body.size }, randomBytes(6).toString('hex'), date, uploadFolder(body.folder));
  if (!plan.ok) return json({ ok: false, error: plan.error }, 400);

  try {
    const uploadUrl = await presignPut(cfg, plan.key, plan.contentType, body.size as number);
    return json({ ok: true, uploadUrl, publicUrl: publicUrlFor(cfg.publicUrl, plan.key), kind: plan.kind, contentType: plan.contentType });
  } catch (err) {
    console.error('media sign failed', err);
    return json({ ok: false, error: 'Could not prepare the upload. Try again.' }, 500);
  }
}
