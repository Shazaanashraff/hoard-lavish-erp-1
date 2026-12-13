-- 023: device login, step 1 of 2 (prepare). See docs/security/device-login.md.
--
-- Why: every till talks to Supabase with the public (anon) key, which ships
-- inside the app and is in this repo's .env. The PIN login is checked in the
-- app, not by the database, so anyone with the key can read customers, change
-- PINs, void sales or start SMS sends. The fix is a real Supabase Auth login
-- per till ("shop device"), checked by the database on every request.
--
-- This step changes nothing for the app that is in the shop today:
--   * creates the device register (device_auth.shop_devices) and its check;
--   * lets a signed-in shop device use every policy anon can use today.
-- Anon keeps working until 024 runs. Run 024 only after every till runs the new
-- app version and has been connected.
--
-- device_auth is its own schema so the public and sandbox copies of the app
-- share one device register, and so PostgREST never exposes it over the API.
-- Every statement is idempotent, because the sandbox bootstrap replays it.

CREATE SCHEMA IF NOT EXISTS device_auth;
REVOKE ALL ON SCHEMA device_auth FROM PUBLIC;
GRANT USAGE ON SCHEMA device_auth TO anon, authenticated, service_role;

-- One row per till. Create the Supabase Auth user first (Dashboard → Authentication),
-- then register it here. Set revoked_at to cut a lost or stolen till off.
CREATE TABLE IF NOT EXISTS device_auth.shop_devices (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  label      TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);
ALTER TABLE device_auth.shop_devices ENABLE ROW LEVEL SECURITY;
-- No policies: only service_role and the SQL Editor can read or change it.
REVOKE ALL ON device_auth.shop_devices FROM PUBLIC, anon, authenticated;
GRANT ALL ON device_auth.shop_devices TO service_role;

-- True when the caller's JWT belongs to a registered, unrevoked shop device.
-- SECURITY DEFINER so policies can call it without reading the table themselves.
CREATE OR REPLACE FUNCTION device_auth.is_shop_device()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM device_auth.shop_devices d
    WHERE d.user_id = auth.uid() AND d.revoked_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION device_auth.is_shop_device() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION device_auth.is_shop_device() TO anon, authenticated, service_role;

-- Same check, reachable over the API from this schema. The send-sms Edge Function
-- calls it with the caller's token to refuse anyone who isn't a shop device.
CREATE OR REPLACE FUNCTION fn_is_shop_device()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$ SELECT device_auth.is_shop_device(); $$;
REVOKE ALL ON FUNCTION fn_is_shop_device() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_is_shop_device() TO authenticated, service_role;

-- Every policy written for anon (017, 019, 020, 021) also applies to
-- authenticated from now on, so a till that has signed in sees the same data as
-- one that hasn't. Policies that already include authenticated are left alone.
DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN
    -- polroles holds role oids; 0 means the policy has no TO clause (everyone).
    SELECT pol.polname, c.relname
    FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    WHERE c.relnamespace = current_schema()::regnamespace
      AND pol.polroles && ARRAY[0::oid, 'anon'::regrole::oid]
      AND NOT ('authenticated'::regrole::oid = ANY (pol.polroles))
  LOOP
    EXECUTE format('ALTER POLICY %I ON %I.%I TO anon, authenticated',
                   p.polname, current_schema(), p.relname);
  END LOOP;
END $$;
