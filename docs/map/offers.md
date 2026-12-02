# Offers / Promotions

> One-line: admins create time-boxed offers (Buy X Get Y, Buy A Get B, % off, amount off, bundle
> price) in **Settings → Offers**; at checkout the cashier sees matching offers and presses
> **Apply** to use them; the saving is recorded on the sale for reports, receipts and returns.
>
> Status: DRAFT · Last verified against code: 2026-12-02 · Commit: (uncommitted)

Read this file (and `docs/fixes/offers.md`) before editing this feature. If the code and this
doc disagree, **the code wins** — fix the doc in the same change and note it in the changelog line.
Design history and the decisions behind it: `docs/plans/offers-feature.md`.

---

## Key files

| File | Role |
|------|------|
| [utils/offers.ts](../../utils/offers.ts) | **The engine** (pure): `evaluateOffers`, `getOfferProgress`, `computeExchangeOfferAdjustment`, `isOfferLive`, `describeOffer`, `spreadAmount`. |
| [components/Offers/OffersManager.tsx](../../components/Offers/OffersManager.tsx) | Settings → Offers UI: list, create/edit form, profit check, pause/duplicate/delete, on-demand results. |
| [components/Offers/ProductVariantPicker.tsx](../../components/Offers/ProductVariantPicker.tsx) | Product picker grouped by base name — one tick = every size/colour. |
| [components/POS/index.tsx](../../components/POS/index.tsx) | Checkout offer cards (Apply / Add N / Remove), line badges, totals, exchange re-pricing. |
| [context/StoreContext.tsx](../../context/StoreContext.tsx) | `offers`, `saveOffer`, `deleteOffer`; `completeSale(..., offerResult)`; realtime + offline replay (`UPSERT_OFFER`). |
| [services/db/offers.ts](../../services/db/offers.ts), [services/localOffers.ts](../../services/localOffers.ts) | DB layer + local-first mirror (LWW merge on `updatedAt`). |
| [supabase/migrations/021_offers.sql](../../supabase/migrations/021_offers.sql) | `offers` table, sale/exchange offer columns, new `fn_complete_sale` signature. |

## How it works

**Create:** `OffersManager` → `saveOffer(offer)` stamps `updatedAt`, merges into local state +
`localOffers` cache, then `executeWithOfflineQueue('UPSERT_OFFER', …, db.upsertOffer)`. Delete is a
soft delete (`deletedAt`) through the same upsert. Other tills get the row via the realtime `offers`
channel (row patched from the payload — no refetch) and a full `fetchOffers()` on startup/refresh
(the table is tiny; a `since` delta is unsafe because `updated_at` is stamped by each till's clock).

**Checkout:** every render, POS computes `getCartOfferCandidates(offers, cart, branch, today)` —
live offers (not deleted/paused, `start_date ≤ today ≤ end_date`, branch matches) that touch a cart
product — and shows one card each. **Nothing is discounted until the cashier presses Apply**
(`appliedOfferIds` state). `evaluateOffers(cartLines, appliedRules)` returns per-line offer savings
and an `applied[]` snapshot. Apply on a Buy-X-Get-Y also tops up the free units of the last-scanned
qualifying variant (stock-capped); Buy-A-Get-B auto-adds the free item only if exactly one GET
product is in stock, otherwise asks the cashier to scan it. On **Complete Sale**, `completeSale`
stamps each line with `offerDiscount` (line total) + `offerId`, sets `sale.offerDiscount` and
`sale.appliedOffers`, and `fn_complete_sale` (021) writes them in the same transaction.

**Money:** `total = subtotal − offerDiscount − discount` where `discount` = manual item + bill
discounts (unchanged meaning). Offers apply first; manual discounts on top (capped so a line can't
go below 0). The offer saving is spread over **every unit that took part**, weighted by price, so
"buy 2 get 3" on 5 × 5,000 pants records 2,000 per unit, not 3 "free" units at a loss.

**Printed bill (`utils/receiptHtml.ts`):** the item Amount column shows the line total **before** the
offer (`(price − item discount) × qty`, e.g. 5,490 × 1), so the Amount column sums to Sub Total. The
offer reduction is shown under the product name (`OFFER: −x`) and as an `Offers (…)` row in the totals.

**Returns / exchanges (re-price what's kept):** `computeExchangeOfferAdjustment` re-runs the sale's
**snapshot** rules (works after the offer ended) on what the customer kept before vs after this
return: `delta = D(before) − D(after)`. `delta > 0` reduces the refund (spread over the returned
offer lines as `unitOfferDiscount`); new items that belong to the same offer count as kept (size
swap → no change); `delta < 0` becomes a discount on those new items.

**Reports:** `total_amount` is still what was paid, so revenue/profit/day-end/ledger need no change;
`total_cost` includes free units. Day End Report adds an **Offers** table (bills, items, free items,
discount) + a summary line. Top products weight revenue by net line value. Offer card → **Results**
pulls the offer period's sales summary on demand and sums bills/discount/revenue/cost/profit.

## Business rules

- **Who can do what:** offers are managed in Settings, which is ADMIN-only (`App.tsx`, `Sidebar.tsx`).
  Any POS user can Apply/Remove an offer at checkout.
- **One offer per unit;** higher `priority` first, ties by list order. Cheapest qualifying units are
  the free ones (BXGY and BAGB).
- **Partial groups:** BXGY gives free units as soon as the buy count is met ("up to Y free").
  Bundle price only applies to complete bundles.
- **Dates** are inclusive store-local calendar days (`YYYY-MM-DD`), matching how sale dates are stored.
- **Sales with offers cannot be edited** from the Dashboard (button disabled; `handleEditSale` guards)
  — use Exchange / Return. Void still works (the sale row and its snapshot go together).
- **Server does not re-validate offer dates**, so offline sales replayed after an offer ends still save.

## Actions & Tools

| Action / call | What it does | Backend touched |
|---------------|--------------|-----------------|
| `saveOffer` / `deleteOffer` | Upsert / soft-delete, offline-queued | `offers` |
| `completeSale(…, offerResult)` | Sale with offer savings + snapshot | `fn_complete_sale` → `sales.offer_discount/applied_offers`, `sale_items.offer_discount/offer_id` |
| `completeExchange` | Exchange lines carry `unitOfferDiscount` | `exchange_items.unit_offer_discount` (only sent when set) |
| `fetchSalesSummary({extended})` | Day-end + offer results read `offer_discount, applied_offers` | `sales` (falls back to pre-021 columns) |

## Gotchas

- **Apply is opt-in by design** — an unapplied offer card is ignored (requested behaviour).
- `CartItem.offerDiscount` is a **line total**, unlike `discount`, which is **per unit**.
- Variants have no parent id: the picker groups by the name before `" — "`; the offer stores explicit
  product ids, so variants created later are **not** included until ticked.
- `completeSaleRPC` refuses to save a sale **with** offers on a pre-021 database (clear error) rather
  than silently dropping the discount; sales without offers still save on old databases.
- Exchange sale search queries Supabase directly, so exchanges can't be exercised in local-only mode.

## Tests

| Path | Covered? | Test file |
|------|----------|-----------|
| Engine: all 5 types, priority, cents, partial groups | ✅ | `utils/offers.test.ts` |
| Return / swap re-pricing | ✅ | `utils/offers.test.ts` |
| Live/status/branch filters, checkout progress hints | ✅ | `utils/offers.test.ts` |
| Settings create → POS Apply → receipt → DB row (5 × 5,000 B2G3 → 10,000 paid, 7,500 cost) | ✅ e2e (sandbox) | `tests/e2e/offers.e2e.ts` |
| Exchange: return 1 of a BOGO bill → refund 0, `unit_offer_discount` saved | ✅ e2e (sandbox) | `tests/e2e/offers.e2e.ts` |
| Offer created + sold offline → both sync with the discount when the network returns | ✅ e2e (sandbox) | `tests/e2e/offline-offers.e2e.ts` |
| Day End Report PDF: Offers table + day's offer total | ✅ e2e (sandbox) | `tests/e2e/day-end-report.e2e.ts` |
| Offers syncing live between two tills (realtime) | ❌ | — (OFF-03) |

---

<!-- changelog: append one line per code change that touched this unit -->
- 2026-12-02 a2e0643 — initial implementation + documentation.
- 2026-12-02 — e2e coverage against the sandbox schema (docs/SANDBOX.md).
- 2026-12-02 — e2e for offline offers + Day End PDF; staff guide screenshots generated by `tests/e2e/guide-screenshots.e2e.ts`.
