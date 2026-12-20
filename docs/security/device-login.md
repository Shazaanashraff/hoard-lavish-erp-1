# Device login (shop devices)

Every till used to talk to Supabase with only the public (anon) key. That key ships inside the
app and is committed in this repo's `.env`, and the staff PIN is checked in the app, not by the
database. So anyone holding the key could read every customer, create a user and set its PIN, void
or delete sales, or start an SMS send that spends real credit.

Device login fixes that without changing how staff work:

- Each till signs in **once** with its own Supabase Auth account, a *shop device*. supabase-js keeps
  that session on the till and refreshes it on its own, also after the till was offline.
- The database accepts a request only from a registered, unrevoked shop device (or `service_role`).
  The public key alone gets an error.
- Staff still pick who is working with their 4-digit PIN, as before.

## What is in the code

| Piece | What it does |
|-------|--------------|
| [022_advisor_fixes.sql](../../supabase/migrations/022_advisor_fixes.sql) | Fixes the Supabase advisor findings: RLS on `app_meta`, `security_invoker` on `v_products_with_stock`, SMS worker RPCs back to service_role only, pinned `search_path` on `fn_sales_daily_totals`. Safe to run any time. |
| [023_device_login_prepare.sql](../../supabase/migrations/023_device_login_prepare.sql) | Creates `device_auth.shop_devices` (the device register), `device_auth.is_shop_device()`, `fn_is_shop_device()`, and opens every anon policy to signed-in devices too. The app in the shop today keeps working. |
| [024_device_login_enforce.sql](../../supabase/migrations/024_device_login_enforce.sql) | Locks it: a PostgREST pre-request check refuses non-devices, every policy needs a device, anon loses its grants. **Run last.** |
| [rollback/024_device_login_enforce_undo.sql](../../supabase/rollback/024_device_login_enforce_undo.sql) | Puts the database back where 023 left it. Not a migration. |
| [services/deviceAuth.ts](../../services/deviceAuth.ts) | Session check (offline-safe), sign-in, sign-out listener, sandbox auto sign-in. |
| [components/DeviceSetup.tsx](../../components/DeviceSetup.tsx) | The one-time "Connect this device" screen. |
| `DeviceGate` in [App.tsx](../../App.tsx) | Shows the setup screen until the till is connected; only then starts `StoreProvider`. |
| [send-sms](../../supabase/functions/send-sms/index.ts) | Refuses callers that aren't shop devices (`rejectUnlessShopDevice`). |
| [tests/e2e/helpers.ts](../../tests/e2e/helpers.ts) | Test REST calls sign in as the sandbox test device. |

`device_auth` is its own schema so the public and sandbox copies of the app share one device
register, and so PostgREST never exposes the register over the API.

## Rollout (in this order)

The order matters: a till still on the old app version stops syncing the moment 024 runs.

1. **Turn off public sign-ups.** Dashboard → Authentication → Sign In / Providers → turn off
   *Allow new users to sign up*. Device accounts are created by you, never by the app.
2. **Run 022 and 023** in the SQL Editor (production). Nothing changes for the tills.
3. **Create one account per till.** Dashboard → Authentication → Users → Add user → Create new user,
   with an email you control, a long password, and *Auto Confirm User* on. Then register it:
   ```sql
   INSERT INTO device_auth.shop_devices (user_id, label)
   SELECT id, 'Till 1 · Main branch' FROM auth.users WHERE email = '<the till''s email>';
   ```
4. **Sandbox.** Create one more account for the sandbox, register it the same way, and put its login
   in `.env.sandbox.local` (git-ignored):
   ```
   VITE_SANDBOX_DEVICE_EMAIL=...
   VITE_SANDBOX_DEVICE_PASSWORD=...
   ```
   Re-run `supabase/sandbox/bootstrap.sql`. The sandbox enforces device login straight away (it
   replays 024 but never switches on the production pre-request check), so this is the place to try
   the new app: `npm run dev:sandbox`, then `npm run test:e2e`.
5. **Release the app** (bump the version) and install it on every till. On first start each till
   shows *Connect this device*: enter that till's login once.
6. **Check every till is connected.** Each one should reach the PIN screen and sync. In the SQL Editor:
   ```sql
   SELECT d.label, u.last_sign_in_at, d.revoked_at
   FROM device_auth.shop_devices d JOIN auth.users u ON u.id = d.user_id ORDER BY d.label;
   ```
7. **Run 024** in the SQL Editor (production).
8. **Deploy the Edge Function:** `supabase functions deploy send-sms`. Deploying it before 024 would
   refuse the old app's SMS sends.
9. **Confirm the public key alone is refused.** A REST call with only the anon key, for example
   `GET /rest/v1/branches?select=id`, should now fail with "This device is not connected to the shop."

## Cutting a till off

Lost or stolen till, or a laptop that shouldn't sync any more:

```sql
UPDATE device_auth.shop_devices SET revoked_at = now()
WHERE user_id = (SELECT id FROM auth.users WHERE email = '<the till''s email>');
```

It takes effect on that till's next request. Also change or delete the account in Authentication →
Users so the session can't be refreshed. To reconnect a till later, clear `revoked_at` and sign in
again on the till.

## Rolling back

If tills are locked out after 024 and you need the old behaviour now, run
`supabase/rollback/024_device_login_enforce_undo.sql` in the SQL Editor. It switches off the
pre-request check, opens the policies to anon again and restores anon's grants, which leaves the
database exactly as 023 left it (checked on a scratch database). The new app keeps working
afterwards, signed in or not. Run 024 again once the tills are sorted.

## Owner view (read-only) logins

The owner companion PWA (`companion/`, hosted at https://hoard-lavish-erp.vercel.app) signs in with
its own Supabase Auth user, registered as a **read-only device** (migration 026,
`device_auth.shop_devices.read_only`). It can read everything a till can read and write nothing:

1. Restrictive RLS policies `hl_viewer_no_insert/update/delete` on every RLS table refuse its writes.
2. After 024, the pre-request check lets it use only GET/HEAD. PostgREST runs those in a read-only
   transaction, so SECURITY DEFINER RPCs can't write either. (024 and 026 both define the same
   pre-request function and column, so they can run in either order.)
3. `fn_is_shop_device()` is false for it, so send-sms refuses it.

Register one (Authentication → Users → Add user first, with a strong password):

```sql
INSERT INTO device_auth.shop_devices (user_id, label, read_only)
SELECT id, 'Owner phone', true FROM auth.users WHERE email = '<owner login email>'
ON CONFLICT (user_id) DO UPDATE SET read_only = true, revoked_at = NULL;
```

Before 024 runs, the companion works too (023 lets any signed-in user use the anon policies) and lock 1
already applies; lock 2 starts with 024. Cut it off like a till (`revoked_at = now()`).

## What this does not fix

- **Any connected till can do everything.** The database knows *which device* is calling, not which
  staff member. Roles (admin vs cashier) are still checked in the app only. Per-staff database roles
  would need staff to sign in with Supabase Auth too.
- **`users.pin_hash` stays readable by connected tills**, on purpose, for the offline PIN check.
  PINs are 4 digits, so a hash is easy to brute-force once someone has a connected till.
- **The repo is public** and `.env` holds the project URL and anon key. After 024 the key alone is
  useless, but making the repo private is still worth it.

## Offline behaviour

The setup screen needs internet once. After that the session lives in the till's local storage. If
the till starts offline with an expired access token, supabase-js can't refresh it and reports a
network error but keeps the session; `getDeviceStatus` treats that as connected, the app starts in
offline mode, and the session refreshes when the network is back.

## Changelog

- 2026-12-13 — added (migrations 022–024, device gate, send-sms caller check).
- 2026-12-13 — read-only owner-view logins (migration 026; 024 carries the same pre-request rule).
