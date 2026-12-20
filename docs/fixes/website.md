# Findings — Website

> Companion to `docs/map/website.md`. One finding per block. Newest issues at the top of their
> severity tier. When a finding is fixed, move it to the "Resolved" section with the commit sha.

Severity and category legend lives in [README.md](./README.md).

---

## Open

### WEB-01 · P0 · TEST · `supabase/migrations/025_web_store.sql`
- **Problem:** the order RPCs move stock and money. Now covered by `tests/e2e/web-orders.e2e.ts`, but that spec
  needs `WEB_E2E_SERVICE_ROLE_KEY` (sandbox) and the sandbox device login in `.env.sandbox.local`; neither is on
  the dev machine, so the spec has not RUN yet. The same cases were run as SQL on the sandbox (2026-12-20).
- **Impact:** until the spec runs, a regression in an order RPC would only be caught by hand.
- **Fix:** add the keys, run `npm run test:e2e`, then move this to Resolved.

### WEB-02 · P1 · EGRESS · `web/lib/catalog.ts`
- **Problem:** the catalogue load reads every published group, variant, media row and stock row in one go.
- **Impact:** fine at ~120 groups; grows with the catalogue. Cached (15 min + tag), so reads are per
  revalidation, not per visitor.
- **Fix:** keep the cache; if the catalogue passes ~1,000 variants, split by section/collection.

### WEB-03 · P2 · SECURITY · `web/app/api/track/route.ts`
- **Problem:** the tracking endpoint is public and unauthenticated (by design); a bot can inflate counts.
- **Impact:** skewed analytics, small DB writes. Payload capped at 64 KB / 500 events, dwell capped.
- **Fix:** add a per-IP rate limit (Vercel firewall rule or middleware) before ads go live.

### WEB-05 · P1 · SECURITY · `supabase/migrations/024_device_login_enforce.sql`
- **Problem:** 024 (API-wide shop-device check) is not applied on live. The web tables and RPCs are guarded by RLS and `device_auth.assert_shop_writer()`, but the older tables are not.
- **Impact:** the older POS tables stay readable/writable with the public key plus a device login only as far as 023/026 allow.
- **Fix:** apply 024 once every till is signed in with its shop login (undo: `ALTER ROLE authenticator RESET pgrst.db_pre_request; NOTIFY pgrst, 'reload config';`).

### WEB-06 · P2 · FEATURE · Koko / MintPay
- **Problem:** only PayHere (when configured), COD and bank transfer are offered. The order RPCs already hold stock for Koko/MintPay.
- **Fix:** add the providers' notification routes next to `/api/payhere/notify`.

---

## Resolved

### WEB-04 · P2 · OPS · `fn_web_release_expired`
- Fixed 2026-12-20: migration 025 schedules `hl_web_release_expired` with pg_cron every 5 minutes (live only; verified active), and `fn_web_place_order` also releases expired holds on every order.
