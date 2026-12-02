# Findings — Offers / Promotions

> Companion to `docs/map/offers.md`. Severity: **P0** data-integrity · **P1** EGRESS (primary goal) ·
> **P2** perf/security · **P3** cleanup/tests. Written 2026-12-02 with the initial implementation.

---

## Open

### OFF-01 · P2 · DEPLOY · `supabase/migrations/021_offers.sql`
Migration 021 must be applied **before** clients on the new version sell with offers. Without it:
saving an offer fails (no `offers` table), and `completeSaleRPC` throws "Apply migration 021" for a
sale that has an offer applied (sales without offers still fall back to the old signature). Report
reads fall back to pre-021 columns, so dashboards keep working.

### OFF-02 · P2 · DESIGN · `components/POS/index.tsx` (exchange new items)
Live offers are **not** offered on brand-new items picked up during an exchange (only same-offer
swaps from the original sale are re-priced). Add an Apply card to the exchange "new items" step if needed.

### OFF-03 · P3 · TEST · offline replay, realtime, Day End PDF
Create → sell → receipt → DB and the BOGO return are covered by `tests/e2e/offers.e2e.ts` (sandbox).
Still untested: `UPSERT_OFFER` offline replay, offers syncing between tills, the Day End PDF offers table.

### OFF-04 · P3 · UX · `utils/offers.ts` `evaluateOffers`
A cart line can be split across two offers, but `sale_items.offer_id` stores only the offer that gave
the most saving on that line. Per-offer totals stay exact in `sales.applied_offers`.

## Resolved

- **Migration 015 could never run · fixed 2026-12-02** — `fn_sales_daily_totals` declared
  `p_branch_id DEFAULT NULL` before two required params (Postgres 42P13). Found by the sandbox build;
  `p_branch_id` moved last (callers use named args). ⚠️ Live may be missing this function or have a
  hand-edited version — check with `pg_get_function_identity_arguments`.

- **017 regression · fixed 2026-12-02 in 021** — migration 017's rewrite of `fn_complete_sale` stopped
  writing the `sale_items` variant snapshot columns (`sku/size/color/barcode/barcode2`) that 011 had
  added. 021's version writes them again.
