-- Undo migration 024 (device login, enforce). See docs/security/device-login.md → "Rolling back".
--
-- Not a migration: scripts/sandbox-build.mjs never reads this folder. Run it in
-- the SQL Editor only if tills are locked out and you need the old behaviour back
-- (any till, signed in or not, can use the public key again). It puts the
-- database back where 023 left it. To undo it in the sandbox, run
-- `SET search_path = sandbox;` first.

-- 1. Stop the pre-request check (production only, same rule as 024).
DO $$
BEGIN
  IF current_schema() <> 'sandbox' THEN
    ALTER ROLE authenticator RESET pgrst.db_pre_request;
    NOTIFY pgrst, 'reload config';
  END IF;
END $$;

-- 2. Policies: open them to anon again and swap the device check for true,
--    which leaves the condition exactly as permissive as before 024.
DO $$
DECLARE
  p RECORD;
  device_check CONSTANT TEXT := '( SELECT device_auth.is_shop_device() AS is_shop_device)';
  using_sql TEXT;
  check_sql TEXT;
BEGIN
  FOR p IN
    SELECT pol.polname, c.relname,
           pg_get_expr(pol.polqual, pol.polrelid) AS qual,
           pg_get_expr(pol.polwithcheck, pol.polrelid) AS with_check
    FROM pg_policy pol
    JOIN pg_class c ON c.oid = pol.polrelid
    WHERE c.relnamespace = current_schema()::regnamespace
      AND pol.polroles = ARRAY['authenticated'::regrole::oid]
      AND (pg_get_expr(pol.polqual, pol.polrelid) LIKE '%device_auth.is_shop_device()%'
        OR pg_get_expr(pol.polwithcheck, pol.polrelid) LIKE '%device_auth.is_shop_device()%')
  LOOP
    using_sql := CASE WHEN p.qual IS NULL THEN ''
      ELSE format(' USING (%s)', replace(p.qual, device_check, 'true')) END;
    check_sql := CASE WHEN p.with_check IS NULL THEN ''
      ELSE format(' WITH CHECK (%s)', replace(p.with_check, device_check, 'true')) END;
    EXECUTE format('ALTER POLICY %I ON %I.%I TO anon, authenticated%s%s',
                   p.polname, current_schema(), p.relname, using_sql, check_sql);
  END LOOP;
END $$;

-- 3. Grants: before 024 anon held the same grants as authenticated, so copy them.
DO $$
DECLARE
  s TEXT := current_schema();
  r RECORD;
BEGIN
  FOR r IN
    SELECT table_name, string_agg(privilege_type, ', ') AS privs
    FROM information_schema.role_table_grants
    WHERE grantee = 'authenticated' AND table_schema = s
    GROUP BY table_name
  LOOP
    EXECUTE format('GRANT %s ON %I.%I TO anon', r.privs, s, r.table_name);
  END LOOP;

  FOR r IN
    SELECT c.relname
    FROM pg_class c
    WHERE c.relnamespace = s::regnamespace AND c.relkind = 'S'
      AND CASE WHEN c.relkind = 'S' THEN has_sequence_privilege('authenticated', c.oid, 'USAGE') END
  LOOP
    EXECUTE format('GRANT ALL ON SEQUENCE %I.%I TO anon', s, r.relname);
  END LOOP;

  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = s::regnamespace
      AND p.prokind = 'f'
      AND p.prorettype <> 'trigger'::regtype
      AND p.proname <> 'fn_is_shop_device'
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', r.sig);
  END LOOP;

  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT ALL ON TABLES TO anon', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT ALL ON SEQUENCES TO anon', s);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT EXECUTE ON FUNCTIONS TO anon', s);
END $$;
