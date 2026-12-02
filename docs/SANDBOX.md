# SANDBOX.md

A safe place to break things, modelled on the Johnnyz POS sandbox: a `sandbox`
**schema inside the live Supabase project** that mirrors `public` — same tables,
same RPCs, different (test) data. No Docker, no second project.

```
public.sales     ← the shop's real money
sandbox.sales    ← test data, same shape, same fn_complete_sale
```

## How it's built

`npm run sandbox:build` → `scripts/sandbox-build.mjs` writes
`supabase/sandbox/bootstrap.sql` from **the same `supabase/migrations/*.sql` files
production uses**, re-pointed at `sandbox`:

- DDL runs with `search_path = sandbox, extensions` — `public` is not on the path,
  so a missing table errors instead of falling through to real data.
- RPC `SET search_path = public, pg_temp` → `sandbox, extensions, public, pg_temp`;
  catalog checks `table_schema = 'public'` → `'sandbox'`.
- The final `payment_method` enum is declared up front (values added later with
  `ALTER TYPE … ADD VALUE` can't be used in the same transaction).
- `supabase/sandbox/seed.sql` adds offer test products (pant 32/34, belt). Migration
  001 already seeds 2 branches, 3 users (**Admin PIN 1234**) and 6 products.
- The generator **refuses to write** if anything still names `public`, and
  `tests/sandbox-bootstrap.test.ts` fails `npm test` if `bootstrap.sql` is out of
  date with the migrations or mentions `public`.

The file is one transaction that starts with `DROP SCHEMA IF EXISTS sandbox CASCADE`,
so **running it again = full reset**.

## One-time setup (Supabase dashboard)

1. **SQL Editor** → paste all of `supabase/sandbox/bootstrap.sql` → **Run**.
2. **Settings → API → Exposed schemas** (Data API settings) → add `sandbox` → Save.
   Without this every call fails with `PGRST106` ("schema must be one of …").

Note: like `public`, the sandbox is reachable with the app's anon key — it must only
ever hold test data.

## Daily use

| What | Command |
|------|---------|
| Run the app on the sandbox (browser, port 3005, pink SANDBOX banner) | `npm run dev:sandbox` |
| Run the end-to-end tests (Playwright, starts dev:sandbox itself) | `npm run test:e2e` |
| After adding a migration | `npm run sandbox:build`, re-run `bootstrap.sql` in the SQL Editor |
| Sandbox data got messy | re-run `bootstrap.sql` |

`npm run dev:sandbox` = `vite --mode sandbox`, which loads `.env` (project URL/key)
plus `.env.sandbox` (`VITE_DB_SCHEMA=sandbox`). `services/supabaseClient.ts` passes
that schema to supabase-js, and realtime listens on the same schema. Shop builds
(`npm run electron:build`) never load `.env.sandbox`, so they always use `public`.

## Rules

- Tests touch **only** `sandbox`. `tests/e2e/helpers.ts` hard-codes the schema in
  every REST call (`Accept-Profile: sandbox`), and every test first waits for the
  SANDBOX banner.
- **SMS is disabled in sandbox mode** (`services/db/sms.ts`): the `send-sms` edge
  function works on `public` and sends real, paid texts.
- `supabase/sandbox/seed.sql` must never mention `public.` (the build refuses).

## E2E coverage (`tests/e2e/*.e2e.ts`)

| Spec | What it proves |
|------|----------------|
| `offers` · Buy 2 Get 3 | Settings → Offers create form (variant tick, profit check 10,000 / profit 2,500); scan → offer card not applied; Apply adds the 3 free pants; total 10,000; invoice shows the offer; DB row: subtotal 25,000, offer 15,000, cost 7,500, `applied_offers` snapshot, line `offer_discount`, size snapshot. |
| `offers` · BOGO return | Return 1 of 2 BOGO pants via Exchange → "Offer re-priced" note, Customer Pays 0; DB exchange `returned_total` 0, `difference` 0, `unit_offer_discount` 5,000. |
