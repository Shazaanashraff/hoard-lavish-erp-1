# Plan — Offers / Promotions (e.g. "Buy 1 Get 1 Free on this pant, 1–7 Dec")

> Status: **IMPLEMENTED 2026-12-02** — the living doc is `docs/map/offers.md` (code wins over this plan).
> Changes made while building: offers are **opt-in at checkout** (cashier presses *Apply*; Apply on
> Buy-X-Get-Y also adds the free units); dates are whole days (`start_date`/`end_date`), not timestamps;
> product lists are arrays on `offers` (no `offer_products` table); the per-sale snapshot is
> `sales.applied_offers` JSONB (no `sale_offers` table); line `offer_discount` is a line total;
> editing an offer sale from the Dashboard is blocked (use Exchange); live offers on new exchange items
> deferred (OFF-02).
> Written 2026-12-02 against v1.4.1. Grounded in: `types.ts`, `utils/cart.ts`, `components/POS/*`,
> `context/StoreContext.tsx`, `services/db/sales.ts`, migrations 010/011/015/017, `docs/map/pos.md`,
> `docs/map/dashboard.md`, `components/Settings.tsx`, `components/Accounting.tsx`,
> `components/SalesHistory.tsx`, `utils/receiptHtml.ts`, `utils/revenue.ts`.

---

## 1. What the feature does

An **admin** opens **Settings → Offers** and creates an offer:

- **Name** shown on screen and receipt (e.g. "Denim BOGO").
- **Type**: what the deal is (see §2).
- **Products it applies to**: specific products, all colour/size variants of a product, a category, or a brand.
- **Time window**: start and end date/time (e.g. 1 Dec 00:00 → 7 Dec 23:59).
- **Branches**: all branches or chosen ones.
- **Status**: Draft / Scheduled / Active / Paused / Ended (worked out from the dates plus a pause switch).

At checkout the POS **applies the offer automatically** whenever the cart qualifies. The cashier sees
"Denim BOGO: −Rs 4,999" on the cart and receipt. The discount is saved on the sale as its own
figure, kept apart from manual discounts, so reports, returns, exchanges, edits and voids stay correct.

## 2. Offer types (v1)

| Type | Example | Fields |
|------|---------|--------|
| `BUY_X_GET_Y` | Buy 1 get 1 free; buy 2 get 1 at 50% | `buy_qty`, `get_qty`, `get_discount_pct` (100 = free) |
| `PERCENT_OFF` | 20% off all pants | `percent` |
| `FIXED_OFF` | Rs 500 off each unit | `amount` (per unit) |
| `BUNDLE_PRICE` | Any 3 t-shirts for Rs 5,000 | `bundle_qty`, `bundle_price` |
| `BUY_A_GET_B` | Buy a pant, get a belt free | BUY list + GET list (`offer_products.role`), `buy_qty`, `get_qty`, `get_discount_pct` |

Optional on every type: `min_qty`, `max_uses_per_bill`.
**BOGO rule:** the free unit is always the **cheapest** qualifying unit, which is standard retail and
can't be gamed.
**Buy A get B rule:** the GET item must be **scanned into the cart**. Stock is real, so it is never
added automatically. When the BUY side qualifies but no GET item is in the cart, POS shows the prompt
"Customer qualifies for 1 free Leather Belt — scan it". A unit can't be both a BUY and a GET unit in
the same match.

## 3. Variants: how "this specific pant" is matched

There is **no parent-product id**. Each variant is its own `products` row named
`"<Base> — <Color> / <Size>"` (`components/Inventory/index.tsx:220, 653`). So:

- The product picker in the offer form **groups by base name**: ticking "Slim Denim Pant" selects every
  variant row. Single variants can still be ticked one by one.
- We save **explicit product ids** (`offer_products`). We don't match by name at runtime, so a later
  rename can't quietly change what an offer covers.
- Variants **added after** the offer was created are *not* included automatically. The offer form shows
  "N new variants of this product aren't in the offer — add?" (or pick category/brand scope instead).
- BOGO across variants counts together: buying a 32 and a 34 of the same pant qualifies.

## 4. Data model (new migration `021_offers.sql`)

```sql
CREATE TABLE offers (
  id UUID PK DEFAULT gen_random_uuid(),
  name TEXT NOT NULL, description TEXT DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('BUY_X_GET_Y','PERCENT_OFF','FIXED_OFF','BUNDLE_PRICE','BUY_A_GET_B')),
  params JSONB NOT NULL,            -- {buy_qty,get_qty,get_discount_pct} | {percent} | {amount} | {bundle_qty,bundle_price}
  scope TEXT NOT NULL CHECK (scope IN ('PRODUCTS','CATEGORY','BRAND')),
  scope_value TEXT,                 -- category/brand name when scope<>PRODUCTS
  branch_ids UUID[],                -- NULL = all branches
  starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL CHECK (ends_at > starts_at),
  is_paused BOOLEAN NOT NULL DEFAULT false,
  priority INT NOT NULL DEFAULT 0,
  created_by UUID, created_at, updated_at, deleted_at TIMESTAMPTZ   -- soft delete, never hard
);
CREATE TABLE offer_products (offer_id UUID REFERENCES offers ON DELETE CASCADE,
  product_id UUID REFERENCES products ON DELETE CASCADE, role TEXT DEFAULT 'BUY', PRIMARY KEY (offer_id, product_id, role));

-- Per-sale audit: which offer ran, with the rule *as it was at sale time* (offers can be edited later)
CREATE TABLE sale_offers (id UUID PK, sale_id UUID REFERENCES sales ON DELETE CASCADE,
  offer_id UUID REFERENCES offers ON DELETE SET NULL, offer_name TEXT NOT NULL,
  offer_snapshot JSONB NOT NULL, discount_total NUMERIC(12,2) NOT NULL);

ALTER TABLE sales          ADD COLUMN offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE sale_items     ADD COLUMN offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0,  -- per UNIT, like `discount`
                           ADD COLUMN offer_id UUID;
ALTER TABLE exchange_items ADD COLUMN unit_offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0,
                           ADD COLUMN offer_id UUID;
ALTER TABLE exchanges      ADD COLUMN offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0;  -- offers on NEW items (D5)
```

Plus: RLS policies matching the existing tables (017 posture); `ALTER PUBLICATION supabase_realtime ADD TABLE offers, offer_products`;
index on `offers(starts_at, ends_at) WHERE deleted_at IS NULL`.

**Money fields stay as they are.** `sales.discount` keeps meaning "manual bill discount".
`sales.total_amount` is still the amount actually paid. Offer money lives in the new `offer_discount`
columns, so every existing report keeps summing `total_amount` and stays correct without changes.
`sales.subtotal` stays gross (`Σ price × qty`).

### Why per-unit allocation
The existing exchange code works out a refund per unit: `price − unitItemDiscount − unitBillDiscountShare`
(`POS/index.tsx:835-866`, `posUtils.getEffectiveLineTotal`). The cart merges identical products into one
line (`quantity: 3`) with a **per-unit** `discount`. So the offer engine turns its discount into a
**per-unit `offerDiscount` on each line**, weighted by price across every unit that took part, and puts any
rounding cents on the last unit (same idea as `allocateDiscountByUnits`). Returns then reuse the same
effective-price path with a third term. A BOGO on 2 × Rs 4,999 therefore stores `offerDiscount = 2,499.50`
per unit, and the receipt still shows it as "Denim BOGO −4,999.00" (D1 covers the return policy this implies).

## 5. Offer engine — `utils/offers.ts` (new, pure, unit-tested)

```ts
evaluateOffers(cart: CartItem[], offers: Offer[], ctx: { branchId; now: Date })
  → { lines: Array<{ productId; offerId?; offerDiscountPerUnit }>, applied: AppliedOffer[], totalOfferDiscount }
```
1. Keep offers that are live: not deleted, not paused, `starts_at ≤ now < ends_at`, branch matches.
2. Expand the cart into units, each tagged with the offers it qualifies for.
3. Each unit gets at most **one** offer (no stacking between offers). Go by `priority`; when tied, apply
   the offer that saves the customer the most (D3).
4. Work out each offer's discount on its units, cheapest unit free for BOGO, then spread it back per unit and per line.
5. Clamp so price − offerDiscount − manual discount is never below 0. Warn when below cost (same warning as manual discounts today).

It runs again on every cart change (a `useMemo` in POS). The cart stores only `quantity`. Discounts are
always worked out fresh from the offer rules, never kept as state, so editing quantities can't leave
stale discounts behind.

`calculateCartTotals` gains an `offerDiscount` input:
`total = subtotal − Σ(item.discount×qty) − offerDiscount − billDiscount`. **Check while building:**
today `calculateCartTotals` ignores line `discount`, but POS adds it in elsewhere. Write one
helper that gets the order right, and have POS, Dashboard edit and exchange all call it.

## 6. Module-by-module impact (the gap checklist)

### 6.1 Settings → new "Offers" tab (`components/Settings.tsx` + new `components/Offers/`)
- New tab id `'OFFERS'` in the `activeTab` union and in both `TabButton` / `TabPill` lists. **Only ADMIN sees it**
  (`currentUser.role === 'ADMIN'`). MANAGER is decision D6.
- List view: name, type, dates, branches, status chip (Scheduled/Active/Paused/Ended), **uses and total
  discount given** (from `sale_offers`), plus Pause/Resume, Edit, Duplicate, End now, and Delete (soft).
- Form: type-specific fields, product picker (grouped by base name with search and barcode scan, reusing
  `ProductScanSearch`), category/brand dropdown, branch multi-select, start/end datetime in **local
  (Asia/Colombo) time** stored as timestamptz, and a live preview ("Cart of 2 × Rs 4,999 → pays Rs 4,999").
- Validation: end after start; 0 < percent ≤ 100; amount and bundle price > 0; at least one product in PRODUCTS scope;
  warn when another active offer overlaps the same products; for BUY_A_GET_B both BUY and GET lists must be non-empty.
- **Editing an offer that has already been used:** changing type or params is blocked once there are sales.
  The admin is told to "End and duplicate". Name, end date and pause stay editable. Past sales keep
  their `offer_snapshot`, so history never changes.

### 6.2 Data layer and state
- `types.ts`: `Offer`, `OfferType`, `AppliedOffer`. Add `offerDiscount?: number; offerId?: string` to
  `CartItem`, `offerDiscount: number; appliedOffers?: AppliedOffer[]` to `SalesRecord`, and
  `unitOfferDiscount?` to `ExchangeLineItem` and `offerDiscount?` to `ExchangeRecord`.
- `services/db/offers.ts` (fetch / insert / update / softDelete, plus `fetchOfferUsage`), re-exported from `supabaseService.ts`.
- `services/localOffers.ts`: an offline mirror using the same pattern as `localCategories.ts`. **Offers
  must work offline**, because the POS applies them with no connection.
- `StoreContext`: `offers` state, `addOffer`/`updateOffer`/`deleteOffer`/`pauseOffer` wrapped in
  `executeWithOfflineQueue` (new `OfflineOperationType`s `ADD_OFFER`/`UPDATE_OFFER`/`DELETE_OFFER`, plus
  replay cases), a realtime listener on `offers`/`offer_products` (small tables, so egress is cheap), and
  a delta fetch with `since=updated_at`, the same as categories and brands.
- `OfflineQueue.tsx`: labels for the new operation types.

### 6.3 POS checkout (`components/POS/index.tsx`)
- Compute `offerResult = evaluateOffers(cart, offers, {branchId, now})` live.
- Cart line: "🏷 Denim BOGO" badge with the discount; the free unit shows as "1 FREE". Totals area: an
  "Offers −Rs X" row placed **before** the manual bill discount.
- Product grid and search: small "OFFER" tag on products with a live offer. Optional banner listing today's offers.
- Manual line and bill discounts **are always allowed on top of offers** (decided). Order: list price →
  offer → manual line discount → bill discount. The line-discount cap changes from "≤ price" to
  "≤ price − offerDiscount", so the net can't go negative. The below-cost warning checks the final net.
  Manual discount and offer discount are saved in separate columns, so reports can tell them apart.
- `handleCheckout` → `completeSale(...)` now passes the lines with `offerDiscount`/`offerId` and the `appliedOffers` snapshot.
- **Date check at checkout:** evaluate once more at the moment of payment. If an offer expired while the
  cart was open, it drops off and the cashier sees "Offer ended".

### 6.4 Sale write — `completeSale` + `fn_complete_sale` (new version in 021)
- RPC gains `p_offer_discount NUMERIC DEFAULT 0` and `p_applied_offers JSONB DEFAULT '[]'`. Each item
  carries `offer_discount` and `offer_id`. The RPC inserts `sale_offers` rows in the **same transaction**.
- Server checks: `subtotal − Σ(item.discount×qty) − Σ(item.offer_discount×qty) − discount ≈ total_amount` (±0.05).
  It does **not** reject an expired offer, because **offline replay** can arrive days late and the
  sale has already happened at the till. Instead it saves the snapshot plus `client_date`, so audits can flag it.
- `completeSaleRPC` legacy fallback: if the server is on the pre-021 signature and the sale has offers,
  **throw "apply migration 021"** rather than silently losing offer data (same as the 008 split pattern).
- Loyalty stays `FLOOR(total_amount/10)`. Customers earn on what they paid, not on the free item.

### 6.5 Receipts (`utils/receiptHtml.ts`, thermal + A4)
- Line rows: show offer savings under the item ("Denim BOGO −4,999.00") or "FREE".
- Totals: a separate "Offer savings" row; the existing `totalSavings` (`receiptHtml.ts:94`) adds `offerDiscount`.
- **Fix needed:** `discountPercent` (`receiptHtml.ts:93`) is `discount/subtotal`. Keep it for manual discount only.
- Exchange receipt: show the offer-adjusted return price.

### 6.6 Reports
Because `total_amount` stays "what was paid", **revenue, profit, KPIs, day-end cash/card and the
ledger are correct without changes**. `total_cost` still includes the free unit's cost, which is right:
the free pant really left stock, so profit falls by its cost. What we add:

| Place | Change |
|-------|--------|
| Dashboard KPIs (`Dashboard/index.tsx:114`) | New admin-only tile "Offer discounts (period)" = Σ `sales.offer_discount`. Needs `offer_discount` added to `fetchSalesSummary` columns (+1 numeric column, minimal egress). |
| Day End Report PDF | New rows "Gross sales (before discounts)", "Manual discounts", "Offer discounts", "Net sales". Per-offer breakdown table (name · times used · units · discount). Items sold count includes free units (they left stock). |
| `fn_sales_daily_totals` (015) | Add `sum_offer_discount`. |
| Top performers (`utils/revenue.ts`) | Today revenue is split across items by **gross** share, so a free item gets revenue credit. Change the weight to **net line value** `(price − discount − offerDiscount) × qty`. Quantity still counts the free unit. |
| SalesHistory detail (`SalesHistory.tsx:1111`) | Show "Offer: Denim BOGO −X" beside the manual discount; per-line offer badge. Filter: "Sales with offer ▾". |
| Accounting (`Accounting.tsx:100`) | No math change (it uses `totalAmount`). Optional: "Offer discounts" as an informational line. |
| New: Offer performance (in the Offers tab) | Per offer: bills, units sold, units given free, discount given, revenue, gross profit, compared with the same number of days before the offer. One RPC `fn_offer_performance(offer_id)` over `sale_offers` + `sale_items` so we don't pull rows to the client (egress goal). |
| CSV exports (`utils/csv.ts`) | Add `offer_name`, `offer_discount` columns. |

### 6.7 Returns and exchanges (`completeExchange`, `POS/index.tsx:835-970`)
- The return line builder adds `unitOfferDiscount = item.offerDiscount` to the effective unit price:
  `effective = price − unitItemDiscount − unitOfferDiscount − unitBillDiscountShare`. That's a one-line
  change in each of: the selection builder (`:850-856`), the new-item pricing (`:965`), and
  `posUtils.getEffectiveLineTotal`.
**Return policy (decided): re-price what the customer keeps.** For lines covered by an offer, the
refund is *not* the sum of per-unit effective prices. Instead, per offer group on the original sale:

```
keptBefore = sold − returned in earlier exchanges          (we already track this for the return cap)
keptAfter  = keptBefore − returning now (+ like-for-like new items, see below)
refund     = net(keptBefore) − net(keptAfter)       // net() = evaluateOffers in historical mode,
                                                      // using sale_offers.offer_snapshot, at the original prices
refund     = clamp(refund, 0, Σ paid for returning units)
```
Manual line discounts and the bill-discount share on the returning units are refunded as today (per unit).

| Scenario (pant Rs 4,999, BOGO) | Paid | Returns | Refund |
|---|---|---|---|
| Bought 2, returns 1 | 4,999 | 1 | **0**: the pant they keep now costs full price |
| Bought 2, returns 2 | 4,999 | 2 | 4,999 |
| Bought 4 (paid 9,998), returns 1 | 9,998 | 1 | **0**: the 3 kept = 1 bundle + 1 full = 9,998 |
| Buy pant get belt (belt Rs 1,500), returns pant only | 4,999 | pant | 4,999 − 1,500 = **3,499**: the belt is re-priced at full |
| Buy pant get belt, returns belt only | 4,999 | belt | **0**: the belt was free |

(Row 3 is correct but surprising: the returned unit was effectively the free one. The test suite must
cover it, and the exchange screen must explain it.)

- Implementation: new `computeOfferAwareRefund(sale, saleOffers, priorExchanges, returning, newItems)` in
  `utils/offers.ts`, called from the return-line builder (`POS/index.tsx:835-866`). The exchange screen
  shows the reason: "1 pant kept → offer no longer applies → refund Rs 0". The cashier sees why
  before confirming.
- To give the stored per-unit figure meaning in `exchange_items`, `effective_unit_price` for a returned offer
  line = refund ÷ qty. Add `unit_offer_discount` for audit. `getEffectiveLineTotal` still works on the stored values.
- **Exchange that swaps a BOGO pant for another size:** if a new item belongs to the **same original offer**
  (e.g. another variant of the pant), it joins `keptAfter` and is priced under the **original snapshot**,
  even if the offer has ended. A size swap of a BOGO pant then nets to 0: kept 1 + new 1 is still a
  bundle. Without this rule the customer would pay Rs 4,999 to change a size.
- **Other new items in an exchange:** offers that are **live now** apply to them, with the engine run on
  the other new items only (assumed D5, confirm).
- `no-sale-return` (no receipt): unchanged, manual price.
- Return-quantity cap logic is unchanged (it caps by quantity, not money).
- `insertExchange` + replay: write `unit_offer_discount`, `offer_id`. `mapExchange` reads them back.

### 6.8 Sale edit and void (Dashboard)
- **Edit** (`updateSale`, the Dashboard edit cart): run `evaluateOffers` on the edit cart using **the
  offers that were live at the original sale time** (`sale.date`), not "now". Otherwise editing
  yesterday's BOGO sale after the offer ends would quietly re-price it. ⚠️ `updateSale` is already broken
  (fixes **POS-02**: it re-inserts through an INSERT-only RPC). **Fix POS-02 first, or in the same change.**
  Otherwise offer rows double up together with the sale.
- **Void** (`fn_void_sale`): `sale_offers` cascades away because the sale row is hard-deleted (POS-09).
  Offer usage counts then drop, which is correct for a void. No extra work.

### 6.9 Inventory and stock
- No change: the free unit is a normal sale item, decrements stock, and writes an `OUT` movement
  `Sale #INV` (already the case). Stock caps in `addToCart` still apply, so a BOGO can't sell stock you don't have.
- Product delete/soft delete: `offer_products` cascade. The Offers list shows "0 products left" warnings.
- Inventory product card: optional "On offer: Denim BOGO" chip.

### 6.10 Customers and SMS
- Loyalty: earned on the paid amount (unchanged). Customer history shows offer savings per bill.
- **SMS tie-in (nice-to-have):** an "Announce via SMS" button on an offer that opens a new SMS campaign
  pre-filled with "Denim BOGO 1–7 Dec at {branch}". It uses the existing `fn_create_sms_campaign`;
  no new backend.

### 6.11 Multi-terminal and offline edge cases
| Case | Behaviour |
|------|-----------|
| Admin creates an offer while a till is offline | The till doesn't have it until it reconnects (realtime/delta). Accepted. |
| Till offline when the offer **ends** | The local clock is the source of truth for applying. The server records `client_date` but doesn't reject. |
| Till clock is wrong | Show a warning in the Offers tab if device clock differs from server by more than 5 min (compare against a Supabase `now()` call). |
| Offer edited mid-day | Each sale keeps its own snapshot; carts recompute live. |
| Two offers overlap on one product | Priority, then best for customer. Only one offer per unit. |
| Cart has 3 units on a buy-1-get-1 | 1 free and 1 paid that isn't in a bundle; the badge reads "add 1 more for another free". |
| Customer buys only 1 | No discount; the cart hint says "Add 1 more Slim Denim to get 1 FREE". |

### 6.12 Backup, restore and import
- `Settings → Backup & Restore` JSON export/import: include `offers` + `offer_products`.
- Product import: no change.

## 7. Build order (each step shippable)

1. **Migration 021** + types + `services/db/offers.ts` + `localOffers` + StoreContext state/realtime/offline ops.
2. **`utils/offers.ts` engine** + `calculateCartTotals` change + **Vitest suite** (BOGO odd/even quantities,
   cheapest-free, mixed variants, rounding cents, overlap priority, expiry boundary, branch filter, clamp).
3. **Settings → Offers tab** (CRUD, admin-gated, preview).
4. **POS apply + `fn_complete_sale` v021 + receipts.**
5. **Returns/exchanges** (effective-price term, like-for-like swap rule, D1/D5).
6. **Reports** (Dashboard tile, Day-End rows + per-offer table, top-performer weighting, SalesHistory, CSV, offer performance RPC).
7. **Sale edit** (after the POS-02 fix), backup/restore, SMS button.
8. Docs: new `docs/map/offers.md` + `docs/fixes/offers.md`. Update `docs/map/pos.md` (offer math in
   checkout + exchange), `docs/map/dashboard.md` (new KPI + Day-End rows), plus `graphify update .`.
   Playwright e2e: create BOGO → sell 2 → receipt shows FREE → Day-End shows offer row → return 1.

## 8. Decisions

Decided 2026-12-02:
- **D1 — Partial return of an offer bundle:** re-price what the customer keeps (§6.7).
- **D2 — Offer types in v1:** all five: BOGO, percent off, fixed off, bundle price, and buy-A-get-B.
- **D4 — Manual discounts on offer items:** always allowed, applied after the offer (§6.3).
- **D6 — Access:** ADMIN only.

Assumed (confirm or change):
- **D3 — Overlapping offers:** one offer per unit, chosen by admin `priority`, then the best deal for the customer.
- **D5 — New items in an exchange:** offers live at exchange time apply, plus same-offer swaps keep the original offer (§6.7).
