/* Supabase Auth (email + password) and a minimal read-only REST client (GET only: this app never writes).
   No SDK: GoTrue and PostgREST are plain HTTPS, and this keeps the offline shell small.
   Only the session tokens are kept on the device (localStorage); sales data is never put there. */

import { SUPABASE_URL, SUPABASE_KEY, SCHEMA } from '../config.js';

const SESSION_KEY = 'hl-companion-session';

const readSession = () => {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
};
const writeSession = (s) => {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode: stay signed in for this tab only */
  }
  memory = s;
};
let memory = readSession();

export const session = () => memory;
export const isSignedIn = () => !!(memory && memory.refresh_token);
export const userEmail = () => (memory && memory.email) || '';

function store(tok) {
  writeSession({
    access_token: tok.access_token,
    refresh_token: tok.refresh_token,
    expires_at: Date.now() + (tok.expires_in - 30) * 1000,
    email: (tok.user && tok.user.email) || (memory && memory.email) || '',
  });
}

const authHeaders = { apikey: SUPABASE_KEY, 'content-type': 'application/json' };

export async function signIn(email, password) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new AuthError('offline', 'You’re offline. Connect to sign in.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const bad = res.status === 400 || res.status === 401;
    throw new AuthError(
      bad ? 'credentials' : 'server',
      bad ? 'That email and password don’t match.' : 'Sign-in is unavailable right now.',
    );
  }
  store(body);
}

export function signOut() {
  writeSession(null);
}

export class AuthError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

async function refresh() {
  if (!memory || !memory.refresh_token) throw new AuthError('signed-out', 'Signed out');
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ refresh_token: memory.refresh_token }),
    });
  } catch {
    throw new AuthError('offline', 'Offline');
  }
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) {
      writeSession(null);
      throw new AuthError('signed-out', 'Your session ended. Sign in again.');
    }
    throw new AuthError('server', 'Couldn’t refresh your session.');
  }
  store(await res.json());
}

async function token() {
  if (!memory) throw new AuthError('signed-out', 'Signed out');
  if (Date.now() >= memory.expires_at) await refresh();
  return memory.access_token;
}

/** GET a PostgREST path and return every row (pages of 1000). */
export async function select(path) {
  const rows = [];
  let retried = false;
  for (let from = 0; ; from += 1000) {
    let res;
    try {
      res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        headers: {
          apikey: SUPABASE_KEY,
          authorization: `Bearer ${await token()}`,
          'accept-profile': SCHEMA,
          range: `${from}-${from + 999}`,
          'range-unit': 'items',
        },
        cache: 'no-store',
      });
    } catch (e) {
      if (e instanceof AuthError) throw e;
      throw new AuthError('offline', 'Offline');
    }
    if (res.status === 401 && !retried) {
      retried = true;
      await refresh();
      from -= 1000;
      continue;
    }
    if (!res.ok) {
      const err = new Error(`${path.split('?')[0]}: ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}
