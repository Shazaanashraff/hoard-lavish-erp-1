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

3. **Device login** (docs/security/device-login.md): the sandbox replays migration 024, so it
   only answers a registered shop device. Create a sandbox device account, register it in
   `device_auth.shop_devices`, and put its login in `.env.sandbox.local` as
   `VITE_SANDBOX_DEVICE_EMAIL` / `VITE_SANDBOX_DEVICE_PASSWORD`. The app signs in with it
   automatically in sandbox mode, and the e2e helpers use it for their REST calls. The register
   lives outside the sandbox schema, so re-running `bootstrap.sql` keeps it.

Note: the sandbox is in the live project — it must only ever hold test data.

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
| `offline-offers` | Network cut (`context.setOffline`): offer created in Settings and a sale with it are queued (`Offline (2)`), nothing in the DB; network back → queue empties by itself; DB has the offer and the sale with `offer_discount` 5,000 and the `applied_offers` snapshot. |
| `day-end-report` | Sale with an offer → Dashboard → Day End Report → Download PDF; the PDF contains the Offers table, the offer name, TOTAL OFFER DISCOUNTS and the day's offer total computed from the sandbox. |
| `web-orders` | Website order life against the sandbox: place (store-style RPC) → confirm → pack → ready → dispatch → delivered becomes one `WEB` sale and stock is taken once; cancel puts stock back; an unpaid PayHere hold that expires releases its stock; overselling is refused. **Skips** unless `WEB_E2E_SERVICE_ROLE_KEY` (the project's service key, for the sandbox only) is in `.env.sandbox.local`. |
| `guide-screenshots` | Not a test (skipped unless `GUIDE_SHOTS=1`): captures real screens from the sandbox for the staff Offers guide. `GUIDE_SHOTS=1 GUIDE_OUT=<dir> npm run test:e2e -- guide-screenshots` |

## Writing an e2e test

New features follow `docs/FEATURE-ROLLOUT.md`; step 5 is a spec here. Put it in
`tests/e2e/<feature>.e2e.ts` (the `.e2e.ts` name keeps Vitest away from it) and build it from
`tests/e2e/helpers.ts`:

| Helper | Does |
|--------|------|
| `login(page)` | Opens the app, types Admin PIN 1234, waits for the SANDBOX banner (the test stops if it isn't the sandbox). |
| `openView(page, 'Point of Sale' \| 'Settings' \| …)` | Clicks a sidebar item. |
| `scan(page, 'PANT-32')` | Types a SKU/barcode into the scan box and presses Enter, like the USB scanner. |
| `completeSaleAndGetInvoice(page)` | Presses Complete Sale; returns `{ invoice, receipt }` (receipt text from the print popup or the invoice modal). |
| `waitForSale(invoice)` | Polls the sandbox until the sale row (with `sale_items`) has been written by the RPC. |
| `sandboxRest(path, init)` | PostgREST call pinned to the `sandbox` schema — set up data before a test, check rows after. |
| `resetOfferFixtures()` | Example of a `beforeEach` reset: puts seed stock back, retires leftover test offers. |

Patterns that keep specs reliable:
- **Assert the database, not just the screen**: after the UI flow, read the row with
  `waitForSale` / `sandboxRest` and check the money fields with the plan's worked numbers.
- **Unique names per run** (`E2E <thing> ${Date.now()}`) and a `beforeEach` that resets the
  stock/fixtures the test uses, so runs don't depend on each other. Prefix test-created rows with `E2E`.
- Set up preconditions through `sandboxRest` (faster), and drive through the UI only the flow
  under test.
- Prefer role/label/placeholder locators (`getByRole('button', { name: 'Apply' })`); add an
  `aria-label` to an icon-only button rather than locating it by CSS position.
- A branch with a thermal printer opens the receipt in a popup in the browser — use
  `completeSaleAndGetInvoice`, which handles both the popup and the modal.
- The browser is the machine's Edge (`PW_CHANNEL=chrome` to use Chrome); no `playwright install` needed.
- Add a row to the "E2E coverage" table above when you add a spec.
