import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase client with the service_role key.
 *
 * The POS database only answers registered shop devices (migrations 023/024); the website
 * server is the one other trusted caller, and it uses service_role. This module is
 * `server-only`: importing it from a Client Component fails the build, so the key can never
 * reach a browser.
 *
 * SUPABASE_DB_SCHEMA picks `public` (the live shop) or `sandbox` (test data, docs/SANDBOX.md).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- schema is chosen at runtime (public | sandbox)
type Db = SupabaseClient<any, any, any>;
let client: Db | null = null;

export function isDbConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function db(): Db {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see web/.env.example).');
  }
  const schema = process.env.SUPABASE_DB_SCHEMA === 'public' ? 'public' : 'sandbox';
  const created: Db = createClient(url, key, {
    db: { schema },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  client = created;
  return created;
}
