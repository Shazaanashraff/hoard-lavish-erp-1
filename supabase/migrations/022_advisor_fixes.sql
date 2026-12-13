-- 022: fixes for the Supabase security advisor findings (Dec 2026).
--
-- Safe to run while the shop is trading: the app never reads app_meta, the
-- view or the two SMS worker RPCs (checked against the code and a day of API
-- logs, Dec 13 2026). Nothing here changes what the current app can do.
--
-- Schema-agnostic on purpose: scripts/sandbox-build.mjs replays this file into
-- the sandbox schema, so it never names public. current_schema() is public in
-- the SQL Editor and sandbox inside bootstrap.sql.

-- 1. app_meta (CRITICAL rls_disabled_in_public).
--    The table was created by hand in the live project, not by a migration, so it
--    may not exist (the sandbox never has it). Turn RLS on and take the API roles'
--    grants away: with no policy, anon/authenticated could read nothing anyway,
--    and the REVOKE keeps it that way even if someone adds a permissive policy.
--    service_role and the SQL Editor are unaffected.
DO $$
BEGIN
  IF to_regclass(format('%I.app_meta', current_schema())) IS NOT NULL THEN
    EXECUTE format('ALTER TABLE %I.app_meta ENABLE ROW LEVEL SECURITY', current_schema());
    EXECUTE format('REVOKE ALL ON %I.app_meta FROM anon, authenticated', current_schema());
  END IF;
END $$;

-- 2. v_products_with_stock (CRITICAL security_definer_view).
--    A plain view runs with its owner's rights, so it skips RLS on products and
--    product_branch_stock. security_invoker makes it obey the caller's policies.
ALTER VIEW v_products_with_stock SET (security_invoker = on);

-- 3. SMS worker RPCs (WARN anon/authenticated can execute SECURITY DEFINER).
--    019 meant these for the send-sms Edge Function (service_role) only, but its
--    REVOKE ... FROM PUBLIC left the direct grant that Supabase's default
--    privileges give anon and authenticated. Without this, anyone holding the
--    public key can claim queued messages or write fake delivery results.
REVOKE EXECUTE ON FUNCTION fn_claim_sms_batch(UUID, INT) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION fn_record_sms_results(UUID, JSONB) FROM anon, authenticated;

-- 4. fn_sales_daily_totals (WARN function_search_path_mutable, flagged in sandbox).
--    Pin the search_path like every other RPC. sandbox-build.mjs rewrites the
--    search_path below to the sandbox path. Guarded because the live public
--    schema doesn't have this function (015 was never applied there, Dec 13 2026).
DO $$
DECLARE
  fn REGPROCEDURE := to_regprocedure(format('%I.fn_sales_daily_totals(date, date, uuid)', current_schema()));
BEGIN
  IF fn IS NOT NULL THEN
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', fn);
  END IF;
END $$;
