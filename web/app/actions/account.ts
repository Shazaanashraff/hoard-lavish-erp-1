'use server';

import { headers } from 'next/headers';
import { db, isDbConfigured } from '@/lib/supabase-server';
import { normalizePhone, toLocalPhone } from '@/lib/checkout-core';
import {
  OTP_MAX_ATTEMPTS, OTP_MAX_PER_IP_HOUR, OTP_MAX_PER_PHONE_HOUR, OTP_TTL_MINUTES,
  codeMatches, generateCode, hashCode, otpMessage,
} from '@/lib/otp-core';
import { isSmsConfigured, sendSms } from '@/lib/sms';
import { endSession, grantOrderAccess, sessionSecret, startSession } from '@/lib/session';

type Result = { ok: true } | { ok: false; error: string };

async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get('x-forwarded-for')?.split(',')[0] ?? h.get('x-real-ip') ?? '').trim().slice(0, 64);
}

/** Step 1 of sign-in: text a 6-digit code to the phone. */
export async function requestCodeAction(rawPhone: string): Promise<Result> {
  if (!isDbConfigured()) return { ok: false, error: 'The shop is not connected yet.' };
  const phone = normalizePhone(String(rawPhone ?? ''));
  if (!phone) return { ok: false, error: 'Enter a Sri Lankan mobile number, like 077 123 4567.' };
  if (!isSmsConfigured()) return { ok: false, error: 'Sign-in by text message isn’t switched on yet.' };

  const ip = await clientIp();
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const [{ count: byPhone }, { count: byIp }] = await Promise.all([
    db().from('web_otp_codes').select('id', { count: 'exact', head: true }).eq('phone', phone).gte('created_at', hourAgo),
    ip ? db().from('web_otp_codes').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('created_at', hourAgo) : Promise.resolve({ count: 0 }),
  ]);
  if ((byPhone ?? 0) >= OTP_MAX_PER_PHONE_HOUR || (byIp ?? 0) >= OTP_MAX_PER_IP_HOUR) {
    return { ok: false, error: 'Too many codes requested. Please try again in an hour.' };
  }

  const code = generateCode();
  const { error } = await db().from('web_otp_codes').insert({
    phone,
    code_hash: hashCode(code, phone, sessionSecret()),
    purpose: 'SIGN_IN',
    expires_at: new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString(),
    ip: ip || null,
  });
  if (error) return { ok: false, error: 'Something went wrong. Please try again.' };
  const sent = await sendSms(phone, otpMessage(code));
  return sent.ok ? { ok: true } : { ok: false, error: 'We couldn’t send the text message. Please try again.' };
}

/** Step 2: check the code, find or create the customer, remember this browser. */
export async function verifyCodeAction(rawPhone: string, rawCode: string, name?: string): Promise<Result> {
  if (!isDbConfigured()) return { ok: false, error: 'The shop is not connected yet.' };
  const phone = normalizePhone(String(rawPhone ?? ''));
  const code = String(rawCode ?? '').replace(/\D/g, '');
  if (!phone || code.length !== 6) return { ok: false, error: 'Enter the 6-digit code from the text message.' };

  const { data: row } = await db()
    .from('web_otp_codes')
    .select('id, code_hash, attempts, expires_at')
    .eq('phone', phone)
    .is('consumed_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row) return { ok: false, error: 'That code has expired. Ask for a new one.' };
  if (row.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, error: 'Too many wrong tries. Ask for a new code.' };

  if (!codeMatches(code, phone, row.code_hash, sessionSecret())) {
    await db().from('web_otp_codes').update({ attempts: row.attempts + 1 }).eq('id', row.id);
    return { ok: false, error: 'That code isn’t right.' };
  }
  // Consume exactly once even if two requests race.
  const { data: consumed } = await db()
    .from('web_otp_codes')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', row.id)
    .is('consumed_at', null)
    .select('id');
  if (!consumed?.length) return { ok: false, error: 'That code was already used.' };

  const { data: customerId, error } = await db().rpc('fn_web_upsert_customer', {
    p_phone: toLocalPhone(phone), p_name: String(name ?? '').slice(0, 80), p_email: '',
  });
  if (error || !customerId) return { ok: false, error: 'We couldn’t find your account. Please try again.' };
  await startSession(customerId as string);
  return { ok: true };
}

export async function signOutAction(): Promise<void> {
  await endSession();
}

/** "Where is my order?" without signing in: the order number plus the phone number on it. */
export async function lookupOrderAction(rawNumber: string, rawPhone: string): Promise<Result> {
  if (!isDbConfigured()) return { ok: false, error: 'The shop is not connected yet.' };
  const number = String(rawNumber ?? '').trim().toUpperCase().replace(/^#/, '');
  const full = /^\d{3,9}$/.test(number) ? `WEB-${number}` : number;
  const phone = normalizePhone(String(rawPhone ?? ''));
  if (!/^WEB-\d{3,9}$/.test(full) || !phone) return { ok: false, error: 'Check the order number and phone number.' };
  const { data } = await db().from('web_orders').select('phone').eq('order_number', full).maybeSingle();
  const tail = (s: string) => s.replace(/\D/g, '').slice(-9);
  // Same message whether the order exists or the phone is wrong: don't reveal which.
  if (!data || tail(data.phone) !== tail(phone)) return { ok: false, error: 'We couldn’t find an order with those details.' };
  await grantOrderAccess(full);
  return { ok: true };
}

/** For the loyalty pop-up: is this browser signed in, and how many points does the customer have? */
export async function loyaltyAction(): Promise<{ connected: boolean; signedIn: boolean; points: number; name: string }> {
  if (!isDbConfigured()) return { connected: false, signedIn: false, points: 0, name: '' };
  const { getSessionCustomer } = await import('@/lib/session');
  const me = await getSessionCustomer();
  return { connected: true, signedIn: !!me, points: me?.loyaltyPoints ?? 0, name: me?.name?.split(' ')[0] ?? '' };
}
