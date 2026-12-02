# FEATURE-ROLLOUT.md

How every new feature (or any change to money, stock, sales, returns or reports)
goes from code to the shop. Nothing reaches the tills until it has run end to end
in the **sandbox** and the **Playwright** suite is green. First used for Offers
(v1.5.0) — see `docs/map/offers.md` for a worked example.

```
plan → build + unit tests → migration → sandbox → e2e spec → full e2e run
     → docs → commit → release → live SQL → live check → watch the first real sale
```

## 1. Plan
- Read `docs/map/<unit>.md` and `docs/fixes/<unit>.md` for every unit you touch.
- Write the plan in `docs/plans/<feature>.md`: what changes in POS, reports, returns/exchanges,
  receipts, offline queue, realtime, backup. List the money rules with worked numbers
  (e.g. "5 × 5,000, cost 1,500 → paid 10,000, profit 2,500") — those numbers become test asserts.

## 2. Build + unit tests
- Put money/stock rules in **pure functions** (`utils/*.ts`) with Vitest tests next to them
  (`utils/<name>.test.ts`). Cover the worked numbers from the plan, rounding, and edge cases.
- `npx tsc --noEmit -p .` and `npm test` must pass.

## 3. Database migration (if the feature needs one)
- New file `supabase/migrations/0NN_<name>.sql`. Rules that the sandbox build depends on:
  - **Never write `public.`** — use unqualified names. Catalog checks use `table_schema = 'public'` /
    `schemaname = 'public'` (the sandbox build rewrites these to `sandbox`).
  - RPCs: `SECURITY DEFINER` + `SET search_path = public, pg_temp`.
  - A parameter with a `DEFAULT` must come **after** every parameter without one (42P13).
  - Changing an RPC's parameters: `DROP FUNCTION IF EXISTS <old signature>` first, so PostgREST
    never sees two overloads; re-`GRANT EXECUTE` to `anon, authenticated`.
  - Make it re-runnable (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`, …).
- Keep the client working on a database that **hasn't** had the migration yet (see the pre-021
  fallbacks in `services/db/sales.ts`), because tills update before the SQL is run — or fail loudly
  with "Apply migration 0NN" when data would otherwise be lost.

## 4. Sandbox (`docs/SANDBOX.md`)
1. `npm run sandbox:build` → regenerates `supabase/sandbox/bootstrap.sql` (it refuses anything that
   names `public`; `npm test` fails if you forget this step).
2. Add any test data the feature needs to `supabase/sandbox/seed.sql` (never `public.`), rebuild.
3. Supabase → **SQL Editor** → run all of `bootstrap.sql`. It rebuilds the `sandbox` schema only;
   on an error nothing is left behind — fix the migration and run it again.
4. Try it by hand: `npm run dev:sandbox` → http://localhost:3005, Admin PIN **1234**, pink SANDBOX banner.

## 5. Playwright spec (`tests/e2e/<feature>.e2e.ts`)
Write at least one test per user journey the feature changes, through the real UI, then assert what
the **database** recorded. See "Writing an e2e test" in `docs/SANDBOX.md`. Typical set:
- the admin/setup flow (create/edit in Settings),
- the till flow (scan → action → Complete Sale → receipt text),
- the after-sale flow (Exchange/return, void, reports) when the feature touches money.

## 6. Full e2e run — the release gate
```bash
npm run test:e2e
```
**Every spec must pass, not only the new one** — the existing specs are the regression check for
checkout and returns. Run it twice; a test that passes only sometimes is a failure.

## 7. Docs
- `docs/map/<unit>.md` (how it works + Tests table with the e2e spec), `docs/fixes/<unit>.md`
  (new flaws/limits), changelog lines, `graphify update .`.
- If shop staff will use it: a short non-technical guide (what to click), for the client.

## 8. Release (CLAUDE.md → "Releasing a New Version")
Only after steps 2 and 6 are green. Bump the version, commit, push, build locally, `gh release create`
with all three files.

## 9. Live database
1. Run the new migration in Supabase → SQL Editor on **live** — ideally before tills restart onto the
   new version, outside shop hours.
2. Run a read-only check query that proves it landed (tables/columns exist, RPC signature, realtime
   publication). Keep that query in the PR/notes — e.g. the 021 check in `docs/map/offers.md`.
3. Watch the first real sale/return that uses the feature (Sales History) and compare with the
   numbers from the plan.

## Checklist (copy into the PR / commit notes)
- [ ] Plan with worked numbers in `docs/plans/`
- [ ] Unit tests for the rules · `tsc` clean · `npm test` green
- [ ] Migration follows the rules above · `npm run sandbox:build` · `bootstrap.sql` run in Supabase
- [ ] Tried by hand in `npm run dev:sandbox`
- [ ] New `tests/e2e/*.e2e.ts` spec(s) · **full** `npm run test:e2e` green, twice
- [ ] Docs + changelog + `graphify update .`
- [ ] Released (3 files) · live SQL run · live check query OK · first real sale checked
