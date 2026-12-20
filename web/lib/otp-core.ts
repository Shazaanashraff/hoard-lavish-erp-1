/** Sign-in code rules (pure). The code is 6 digits, valid 10 minutes, 5 tries, stored only as an HMAC. */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
/** At most this many codes per phone per hour, and per IP per hour (SMS costs money). */
export const OTP_MAX_PER_PHONE_HOUR = 4;
export const OTP_MAX_PER_IP_HOUR = 12;

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashCode(code: string, phone: string, secret: string): string {
  return createHmac('sha256', secret).update(`${phone}:${code}`).digest('hex');
}

export function codeMatches(code: string, phone: string, storedHash: string, secret: string): boolean {
  const a = Buffer.from(hashCode(code.trim(), phone, secret), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hashToken(token: string, secret: string): string {
  return createHmac('sha256', secret).update(`session:${token}`).digest('hex');
}

export const otpMessage = (code: string): string =>
  `Hoard Lavish: your sign-in code is ${code}. It works for ${OTP_TTL_MINUTES} minutes. Don't share it.`;
