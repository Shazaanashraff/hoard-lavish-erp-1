-- 026: read-only "owner view" logins for the companion PWA (companion/).
-- See docs/security/device-login.md → "Owner view (read-only) logins".
--
-- The companion signs in with a Supabase Auth user registered in
-- device_auth.shop_devices with read_only = true. Such a login can read what a
-- till can read and nothing else: the database refuses every write.
--
-- Three locks, so one gap doesn't reopen writes:
--   1. Restrictive RLS policies: INSERT / UPDATE / DELETE by a read-only device
--      fail on every table in this schema that has row level security.
--   2. The PostgREST pre-request check (024) lets a read-only device use only GET
--      and HEAD. PostgREST runs those in a READ ONLY transaction, so even a
--      SECURITY DEFINER RPC (fn_complete_sale, fn_void_sale, ...) cannot write.
--      This lock is live once 024 has switched the check on.
--   3. fn_is_shop_device() answers false for a read-only device, so the send-sms
--      Edge Function refuses it without a redeploy.
--
-- Register a viewer (SQL Editor), after creating the Auth user in the Dashboard:
--   INSERT INTO device_auth.shop_devices (user_id, label, read_only)
--   SELECT id, 'Owner phone', true FROM auth.users WHERE email = '<owner login email>'
--   ON CONFLICT (user_id) DO UPDATE SET read_only = true, revoked_at = NULL;
-- Cut it off: UPDATE device_auth.shop_devices SET revoked_at = now() WHERE label = 'Owner phone';
--
-- Every statement is idempotent: the sandbox bootstrap replays it, and 024 carries
-- the same column, function and pre-request check so the order 024/026 run in on
-- live does not matter.

ALTER TABLE device_auth.shop_devices
  ADD COLUMN IF NOT EXISTS read_only BOOLEAN NOT NULL DEFAULT false;

-- True when the caller is a registered, unrevoked device marked read-only.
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

-- 1. Restrictive write policies on every RLS table in this schema.
--    Restrictive policies are ANDed with the permissive ones, so tills are untouched
--    (the check is false for them) and read-only devices can't write anywhere.
DO $$
DECLARE
  t RECORD;
  s TEXT := current_schema();
BEGIN
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    WHERE c.relnamespace = s::regnamespace
      AND c.relkind IN ('r', 'p')
      AND c.relrowsecurity
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS hl_viewer_no_insert ON %I.%I', s, t.relname);
    EXECUTE format('DROP POLICY IF EXISTS hl_viewer_no_update ON %I.%I', s, t.relname);
    EXECUTE format('DROP POLICY IF EXISTS hl_viewer_no_delete ON %I.%I', s, t.relname);
    EXECUTE format(
      'CREATE POLICY hl_viewer_no_insert ON %I.%I AS RESTRICTIVE FOR INSERT TO authenticated
         WITH CHECK (NOT (SELECT device_auth.is_read_only_device()))', s, t.relname);
    EXECUTE format(
      'CREATE POLICY hl_viewer_no_update ON %I.%I AS RESTRICTIVE FOR UPDATE TO authenticated
         USING (NOT (SELECT device_auth.is_read_only_device()))
         WITH CHECK (NOT (SELECT device_auth.is_read_only_device()))', s, t.relname);
    EXECUTE format(
      'CREATE POLICY hl_viewer_no_delete ON %I.%I AS RESTRICTIVE FOR DELETE TO authenticated
         USING (NOT (SELECT device_auth.is_read_only_device()))', s, t.relname);
  END LOOP;
END $$;

-- 2. Pre-request check: same as 024, plus the read-only rule. Defining it does
--    nothing until 024 points PostgREST at it.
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
GRANT EXECUTE ON FUNCTION device_auth.hl_pre_request() TO anon, authenticated, service_role;

-- 3. The send-sms Edge Function's check: tills only.
CREATE OR REPLACE FUNCTION fn_is_shop_device()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$ SELECT device_auth.is_shop_device() AND NOT device_auth.is_read_only_device(); $$;
REVOKE ALL ON FUNCTION fn_is_shop_device() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_is_shop_device() TO authenticated, service_role;
