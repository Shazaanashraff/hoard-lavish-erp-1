-- 024: device login, step 2 of 2 (enforce). See docs/security/device-login.md.
--
-- RUN THIS LAST. After it, the public key alone can do nothing: every API call
-- must carry the login of a registered shop device. A till still on an older
-- app version (or not yet connected) stops syncing until it is updated and
-- connected. Order: 022 + 023 → release the app → connect every till → 024 →
-- deploy the send-sms Edge Function.
--
-- Three locks, so one mistake doesn't reopen everything:
--   1. A PostgREST pre-request check refuses any request that isn't from a
--      shop device (or service_role), for tables and RPCs alike.
--   2. Every policy is narrowed from anon to signed-in shop devices.
--   3. anon loses its table, sequence and function grants in this schema.
--
-- Undo (SQL Editor), if a till is stuck and you need the old behaviour back now:
--   ALTER ROLE authenticator RESET pgrst.db_pre_request; NOTIFY pgrst, 'reload config';
-- then follow "Rolling back" in docs/security/device-login.md for the grants.

-- 1. Pre-request check. PostgREST runs it after switching to the caller's role,
--    so current_user is anon, authenticated or service_role. SECURITY INVOKER on
--    purpose: a definer function would see its owner as current_user.
--    It also carries 026's read-only rule (owner-view logins may only GET/HEAD),
--    with the column and function it needs, so 024 and 026 can run in either order.
ALTER TABLE device_auth.shop_devices
  ADD COLUMN IF NOT EXISTS read_only BOOLEAN NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION device_auth.is_read_only_device()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM device_auth.shop_devices d
    WHERE d.user_id = auth.uid() AND d.revoked_at IS NULL AND d.read_only
  );
$$;
REVOKE ALL ON FUNCTION device_auth.is_read_only_device() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION device_auth.is_read_only_device() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION device_auth.hl_pre_request()
RETURNS VOID
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF current_user IN ('service_role', 'postgres', 'supabase_admin') THEN
    RETURN;
  END IF;
  IF current_user = 'authenticated' AND device_auth.is_shop_device() THEN
    IF device_auth.is_read_only_device()
       AND coalesce(current_setting('request.method', true), 'GET') NOT IN ('GET', 'HEAD') THEN
      RAISE EXCEPTION 'This login can only view the shop.'
        USING ERRCODE = '42501',
              HINT = 'Changes are made in the Hoard Lavish POS.';
    END IF;
    RETURN;
  END IF;
  RAISE EXCEPTION 'This device is not connected to the shop.'
    USING ERRCODE = '42501',
          HINT = 'Open the app and connect this device with its shop login.';
END;
$$;
REVOKE ALL ON FUNCTION device_auth.hl_pre_request() FROM PUBLIC;
-- anon must be able to run it, or PostgREST can't refuse anon with a clear error.
GRANT EXECUTE ON FUNCTION device_auth.hl_pre_request() TO anon, authenticated, service_role;

-- 2. Narrow every policy that anon could use to signed-in shop devices.
--    The original condition is kept and ANDed with the device check. Running this
--    twice is harmless: after the first run no policy names anon any more.
DO $$
DECLARE
  p RECORD;
  using_sql TEXT;
  check_sql TEXT;
BEGIN
  FOR p IN
    -- polroles holds role oids; 0 means the policy has no TO clause (everyone).
    SELECT pol.polname AS policyname, c.relname AS tablename,
           pg_get_expr(pol.polqual, pol.polrelid) AS qual,
           pg_get_expr(pol.polwithcheck, pol.polrelid) AS with_check
    FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    WHERE c.relnamespace = current_schema()::regnamespace
      AND pol.polroles && ARRAY[0::oid, 'anon'::regrole::oid]
  LOOP
    using_sql := CASE WHEN p.qual IS NULL THEN ''
      ELSE format(' USING ((%s) AND (SELECT device_auth.is_shop_device()))', p.qual) END;
    check_sql := CASE WHEN p.with_check IS NULL THEN ''
      ELSE format(' WITH CHECK ((%s) AND (SELECT device_auth.is_shop_device()))', p.with_check) END;
    EXECUTE format('ALTER POLICY %I ON %I.%I TO authenticated%s%s',
                   p.policyname, current_schema(), p.tablename, using_sql, check_sql);
  END LOOP;
END $$;

-- 3. Take anon's grants away in this schema.
--    Functions: anon also gets EXECUTE through PUBLIC, so revoke that too, but
--    first note who else held EXECUTE and give it back to exactly them. That keeps
--    022's service_role-only SMS worker RPCs service_role-only. Trigger functions
--    are skipped: nobody calls them over the API.
DO $$
DECLARE
  s TEXT := current_schema();
  f RECORD;
  auth_had BOOLEAN;
  svc_had BOOLEAN;
BEGIN
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM anon', s);
  EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA %I FROM anon', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON TABLES FROM anon', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON SEQUENCES FROM anon', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON FUNCTIONS FROM anon', s);

  FOR f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = s
      AND p.prokind = 'f'
      AND p.prorettype <> 'trigger'::regtype
  LOOP
    auth_had := has_function_privilege('authenticated', f.sig, 'EXECUTE');
    svc_had  := has_function_privilege('service_role', f.sig, 'EXECUTE');
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    IF auth_had THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig); END IF;
    IF svc_had  THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig); END IF;
  END LOOP;
END $$;

-- 4. Switch the pre-request check on. Production only: the sandbox bootstrap
--    replays every migration, and rebuilding the sandbox must never switch the
--    check on for the live shop before you run this file yourself.
DO $$
BEGIN
  IF current_schema() <> 'sandbox' THEN
    ALTER ROLE authenticator SET pgrst.db_pre_request = 'device_auth.hl_pre_request';
    NOTIFY pgrst, 'reload config';
  END IF;
END $$;
