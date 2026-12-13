import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase, IS_SANDBOX } from './supabaseClient';

/**
 * Device login (docs/security/device-login.md).
 *
 * Each till signs in ONCE with its own Supabase Auth account (a "shop device").
 * supabase-js keeps that session in localStorage and refreshes it on its own, so
 * every later request carries the device's token instead of the bare public key.
 * The database refuses requests from anything that isn't a registered device.
 *
 * This is separate from the staff PIN login, which still picks who is working.
 */

export type DeviceStatus = 'connected' | 'needs-setup';

/**
 * Whether this till has a device session. Offline with an expired token,
 * supabase-js can't refresh and returns a retryable network error but keeps the
 * stored session, so that still counts as connected: the app starts in offline
 * mode and the session refreshes once the network is back.
 */
export async function getDeviceStatus(): Promise<DeviceStatus> {
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return 'connected';
  if (error && isAuthRetryableFetchError(error)) return 'connected';

  if (IS_SANDBOX) {
    const auto = await signInSandboxDevice();
    if (auto) return 'connected';
  }
  return 'needs-setup';
}

/** Signs this till in as a shop device. Returns a message to show on failure. */
export async function connectDevice(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return null;
  const message = error.message;
  if (isAuthRetryableFetchError(error)) return 'No internet connection. Connect to the internet and try again.';
  if (message.toLowerCase().includes('invalid login')) return 'That email or password is wrong.';
  return message;
}

/** Calls back when the device session ends (revoked, refresh token rejected). */
export function onDeviceSignedOut(callback: () => void): () => void {
  const { data } = supabase.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') callback();
  });
  return () => data.subscription.unsubscribe();
}

/**
 * Sandbox only (npm run dev:sandbox, e2e tests): sign in with the sandbox test
 * device from .env.sandbox.local, which git ignores. Shop builds never read it.
 */
async function signInSandboxDevice(): Promise<boolean> {
  const email = import.meta.env.VITE_SANDBOX_DEVICE_EMAIL as string | undefined;
  const password = import.meta.env.VITE_SANDBOX_DEVICE_PASSWORD as string | undefined;
  if (!email || !password) return false;
  return (await connectDevice(email, password)) === null;
}
