# Findings — Website

> Companion to `docs/map/website.md`. One finding per block. Newest issues at the top of their
> severity tier. When a finding is fixed, move it to the "Resolved" section with the commit sha.

Severity and category legend lives in [README.md](./README.md).

---

## Open

### WEB-01 · P0 · TEST · `supabase/migrations/025_web_store.sql`
- **Problem:** `fn_web_place_order`, `fn_web_complete_order` and `fn_web_release_order` move stock and
  money but were only checked with manual SQL on the sandbox.
- **Impact:** a regression could oversell or double-deduct stock.
- **Fix:** add `tests/e2e/web-orders.e2e.ts` (place → complete, place → cancel, expiry, out of stock)
  before release, per `docs/FEATURE-ROLLOUT.md`.

### WEB-02 · P1 · EGRESS · `web/lib/catalog.ts`
- **Problem:** the catalogue load reads every published group, variant, media row and stock row in one go.
- **Impact:** fine at ~120 groups; grows with the catalogue. Cached (15 min + tag), so reads are per
  revalidation, not per visitor.
- **Fix:** keep the cache; if the catalogue passes ~1,000 variants, split by section/collection.

### WEB-03 · P2 · SECURITY · `web/app/api/track/route.ts`
- **Problem:** the tracking endpoint is public and unauthenticated (by design); a bot can inflate counts.
- **Impact:** skewed analytics, small DB writes. Payload capped at 64 KB / 500 events, dwell capped.
- **Fix:** add a per-IP rate limit (Vercel firewall rule or middleware) before ads go live.

### WEB-04 · P2 · OPS · `fn_web_release_expired`
- **Problem:** expired payment holds are released only when something calls the function.
- **Impact:** unpaid PayHere/Koko/MintPay orders keep stock reserved.
- **Fix:** schedule it with pg_cron every 5 minutes when 025 goes live.

---

## Resolved
