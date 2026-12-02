import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
    console.warn(
        '⚠️ Supabase credentials missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local'
    );
}

/**
 * Which Postgres schema every table / RPC call goes to. `public` is the real shop
 * data; `sandbox` is the test mirror (docs/SANDBOX.md), selected only by
 * `npm run dev:sandbox` / the e2e tests via `.env.sandbox`. Shop builds never set it.
 */
export const DB_SCHEMA: string = (import.meta.env.VITE_DB_SCHEMA as string | undefined) || 'public';
export const IS_SANDBOX = DB_SCHEMA !== 'public';

export const supabase = createClient(supabaseUrl ?? '', supabaseAnonKey ?? '', {
    db: { schema: DB_SCHEMA },
});
