import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildBootstrap, transformMigration } from '../scripts/sandbox-build.mjs';

const normalize = (s: string) => s.replace(/\r\n/g, '\n');

describe('sandbox bootstrap (docs/SANDBOX.md)', () => {
  it('is up to date with supabase/migrations — run `npm run sandbox:build` after adding a migration', () => {
    const committed = normalize(readFileSync(resolve('supabase/sandbox/bootstrap.sql'), 'utf8'));
    expect(committed).toBe(normalize(buildBootstrap()));
  });

  it('never names the public schema outside comments', () => {
    const sql = normalize(buildBootstrap()).replace(/--.*$/gm, '');
    expect(sql).not.toMatch(/\bpublic\s*\./i);
    expect(sql).not.toMatch(/'public'/);
    expect(sql).not.toMatch(/search_path\s*=\s*public\b/i);
  });

  it('refuses a migration that would still touch public', () => {
    expect(() => transformMigration('ALTER TABLE public.sales ADD COLUMN x INT;', '999_bad.sql')).toThrow(/public/);
  });

  it('re-points RPC search paths and catalog checks at sandbox', () => {
    const out = transformMigration(
      "CREATE FUNCTION f() RETURNS int SET search_path = public, pg_temp AS $$ SELECT 1 $$ LANGUAGE sql;\n" +
      "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public';",
      '998_ok.sql',
    );
    expect(out).toContain('SET search_path = sandbox, extensions, public, pg_temp');
    expect(out).toContain("table_schema = 'sandbox'");
  });
});
