'use server';

import { db, isDbConfigured } from '@/lib/supabase-server';
import { normalizePhone } from '@/lib/checkout-core';
import { findGiftCard } from '@/lib/store-data';

type Result = { ok: true; message?: string } | { ok: false; error: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function subscribeAction(rawEmail: string): Promise<Result> {
  const email = String(rawEmail ?? '').trim().toLowerCase().slice(0, 120);
  if (!EMAIL.test(email)) return { ok: false, error: 'That email doesn’t look right.' };
  if (!isDbConfigured()) return { ok: false, error: 'The shop is not connected yet.' };
  const { error } = await db().from('web_newsletter').upsert({ email, unsubscribed_at: null }, { onConflict: 'email' });
  return error ? { ok: false, error: 'Something went wrong. Please try again.' } : { ok: true, message: 'You’re on the list.' };
}

/** "Tell me when it's back" for one sold-out size/colour. */
export async function notifyBackInStockAction(productId: string, contact: string, channel: 'EMAIL' | 'WHATSAPP'): Promise<Result> {
  if (!isDbConfigured()) return { ok: false, error: 'The shop is not connected yet.' };
  if (!/^[0-9a-f-]{36}$/i.test(String(productId))) return { ok: false, error: 'Something went wrong.' };
  const value = String(contact ?? '').trim();
  let email = '';
  let phone = '';
  if (channel === 'WHATSAPP') {
    const p = normalizePhone(value);
    if (!p) return { ok: false, error: 'Enter a Sri Lankan mobile number.' };
    phone = p;
  } else {
    if (!EMAIL.test(value)) return { ok: false, error: 'That email doesn’t look right.' };
    email = value.toLowerCase().slice(0, 120);
  }
  const { data: variant } = await db().from('web_product_variants').select('group_id').eq('product_id', productId).maybeSingle();
  const { data: dup } = await db()
    .from('web_back_in_stock')
    .select('id')
    .eq('product_id', productId)
    .eq('email', email)
    .eq('phone', phone)
    .is('notified_at', null)
    .limit(1);
  if (!dup?.length) {
    const { error } = await db().from('web_back_in_stock').insert({
      product_id: productId, group_id: variant?.group_id ?? null, email, phone, channel,
    });
    if (error) return { ok: false, error: 'Something went wrong. Please try again.' };
  }
  return { ok: true, message: 'We’ll let you know the moment it’s back.' };
}

/** Gift card balance by code. Same answer for unknown / used / expired so codes can't be probed. */
export async function giftCardBalanceAction(code: string): Promise<{ ok: true; balance: number; expiresAt: string | null } | { ok: false; error: string }> {
  if (!isDbConfigured()) return { ok: false, error: 'The shop is not connected yet.' };
  const g = await findGiftCard(String(code ?? ''));
  return g ? { ok: true, balance: g.balance, expiresAt: g.expiresAt } : { ok: false, error: 'We couldn’t find an active gift card with that code.' };
}
