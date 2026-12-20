import 'server-only';
import { randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { db } from './supabase-server';
import { hashToken } from './otp-core';

/**
 * "Remember this browser" session. The cookie holds a random token; only its HMAC is stored
 * (web_customer_sessions). 60 days, httpOnly, sameSite=lax. SESSION_SECRET must be set in production.
 */
const COOKIE = 'hl_session';
const DAYS = 60;

export function sessionSecret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET (16+ characters) must be set.');
  return 'dev-only-session-secret-not-for-production';
}

export interface SessionCustomer {
  id: string;
  name: string;
  phone: string;
  email: string;
  loyaltyPoints: number;
}

export async function startSession(customerId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const ua = (await headers()).get('user-agent') ?? '';
  const { error } = await db().from('web_customer_sessions').insert({
    customer_id: customerId,
    token_hash: hashToken(token, sessionSecret()),
    user_agent: ua.slice(0, 200),
  });
  if (error) throw new Error('Could not start your session.');
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: DAYS * 24 * 3600,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    await db()
      .from('web_customer_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('token_hash', hashToken(token, sessionSecret()));
  }
  jar.delete(COOKIE);
}

/** The signed-in customer, or null. Request-time: call it inside <Suspense> or a server action. */
export async function getSessionCustomer(): Promise<SessionCustomer | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const since = new Date(Date.now() - DAYS * 24 * 3600 * 1000).toISOString();
  const { data } = await db()
    .from('web_customer_sessions')
    .select('id, customers(id, name, phone, email, loyalty_points)')
    .eq('token_hash', hashToken(token, sessionSecret()))
    .is('revoked_at', null)
    .gte('created_at', since)
    .maybeSingle();
  const c = (data as { customers: { id: string; name: string; phone: string; email: string | null; loyalty_points: number } | null } | null)?.customers;
  if (!c) return null;
  return { id: c.id, name: c.name, phone: c.phone, email: c.email ?? '', loyaltyPoints: c.loyalty_points ?? 0 };
}

/**
 * Order access without signing in: orders placed from this browser are remembered in a signed cookie,
 * so the confirmation page opens straight after checkout. Anyone else proves the order is theirs by
 * order number + the phone number on it (lookupOrder action).
 */
const ORDERS_COOKIE = 'hl_orders';

async function sign(value: string): Promise<string> {
  const { createHmac } = await import('node:crypto');
  return createHmac('sha256', sessionSecret()).update(`orders:${value}`).digest('hex').slice(0, 32);
}

export async function grantOrderAccess(orderNumber: string): Promise<void> {
  const jar = await cookies();
  const current = await readGrantedOrders();
  const next = [orderNumber, ...current.filter(n => n !== orderNumber)].slice(0, 20);
  const value = next.join(',');
  jar.set(ORDERS_COOKIE, `${value}.${await sign(value)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 90 * 24 * 3600,
  });
}

export async function readGrantedOrders(): Promise<string[]> {
  const raw = (await cookies()).get(ORDERS_COOKIE)?.value;
  if (!raw) return [];
  const i = raw.lastIndexOf('.');
  if (i < 1) return [];
  const value = raw.slice(0, i);
  if ((await sign(value)) !== raw.slice(i + 1)) return [];
  return value.split(',').filter(n => /^WEB-\d{3,9}$/.test(n));
}
