import 'server-only';

/**
 * One SMS through text.lk (the same gateway the POS campaigns use; the token lives only on the server).
 * Returns ok:false instead of throwing so a gateway problem never breaks a page.
 */
export function isSmsConfigured(): boolean {
  return Boolean(process.env.TEXTLK_API_TOKEN && process.env.TEXTLK_SENDER_ID);
}

export async function sendSms(recipient94: string, message: string): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.TEXTLK_API_TOKEN;
  const sender = process.env.TEXTLK_SENDER_ID;
  if (!token || !sender) return { ok: false, error: 'SMS is not set up on this site yet.' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(process.env.TEXTLK_API_URL ?? 'https://app.text.lk/api/v3/sms/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ recipient: recipient94, sender_id: sender, type: 'plain', message }),
      signal: controller.signal,
    });
    const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string };
    if (res.ok && body.status === 'success') return { ok: true };
    return { ok: false, error: String(body.message ?? `SMS gateway said no (HTTP ${res.status})`).slice(0, 200) };
  } catch {
    return { ok: false, error: 'Could not reach the SMS gateway.' };
  } finally {
    clearTimeout(timer);
  }
}
