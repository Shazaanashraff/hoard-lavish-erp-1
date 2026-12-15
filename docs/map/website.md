# Website (online store + POS Website section)

> The hoardlavish.com store (Next.js, `web/`) and the POS screen that runs it: which POS products
> are on sale online, and web orders. Same Supabase project and the same stock as the shops.
>
> Status: DRAFT (groundwork) · Last verified against code: 2026-12-13 · Commit: uncommitted

Read this file (and `docs/fixes/website.md`) before editing this feature. Plan and decisions:
`docs/ecommerce/01-DECISIONS.md`, `docs/ecommerce/03-ARCHITECTURE.md`. If the code and this doc
disagree, **the code wins**: fix the doc in the same change.

---

## Key files

| File | Role |
|------|------|
| `components/Website/index.tsx` | POS UI entry point: Orders, Products ("On website"), Settings tabs |
| `services/db/web.ts` | POS DB layer: variant links, publish RPC, web orders list |
| `utils/webGrouping.ts` | Client copy of `fn_web_group_key`, used to preview product grouping |
| `supabase/migrations/025_web_store.sql` | All `web_*` / `analytics_*` tables and the `fn_web_*` RPCs (the real logic) |
| `web/lib/catalog.ts` + `web/lib/catalog-core.ts` | Store: cached catalogue reads (service_role) and the pure price/stock/grouping rules |
| `web/lib/attribution.ts`, `web/lib/track-core.ts`, `web/app/api/track/route.ts` | Visit source classification and the daily analytics roll-up |
| `web/app/api/revalidate/route.ts` | POS → store cache refresh (`REVALIDATE_SECRET`) |

## How it works

- **Grouping.** One website product = one `web_product_groups` row; each POS product (a colour/size
  variant) links to it through `web_product_variants`. The group is found by name:
  `fn_web_group_key(name, size)` strips the `— Colour / Size` tail or a trailing size. Live data:
  425 products → about 120 groups. `fn_web_move_variant` fixes a wrong grouping by hand.
- **Publishing.** Website → Products tab → tick "On website" → `setProductOnWebsite` (StoreContext)
  → `db.setProductOnWebsite` → RPC `fn_web_set_product_published(product_id, published)`, which
  creates the group (unpublished slug from the name) if needed and returns the group id.
  Not offline-queued: the database decides the group, so it needs a connection.
- **Loading.** `refreshWebsite()` runs when the Website view opens (not part of the initial load,
  poll or realtime: egress). A missing table/RPC (`42P01`, `PGRST205`, `PGRST202`, `42883`) sets
  `webStoreStatus = 'missing'` and the screen asks for migration 025.
- **Orders (store side, built later).** The store server calls `fn_web_place_order` (service_role
  only): it locks the stock rows, takes the stock off `product_branch_stock` at the fulfilment
  branch and writes `web_stock_reservations`. PayHere/Koko/MintPay orders hold for 30 minutes
  (`PENDING_PAYMENT`); `fn_web_release_expired` returns the stock. `fn_web_complete_order` writes
  a `sales` row with `channel = 'WEB'` (no second stock move) and adds loyalty points (1 per Rs 10).
- **Store reads.** The Next.js server uses the service_role key (`server-only`), `SUPABASE_DB_SCHEMA`
  picks `public` or `sandbox`. Catalogue functions are `'use cache'` with tag `catalog`; the POS
  calls `/api/revalidate` after changes (wiring pending).
- **Analytics.** The browser sends event batches to `/api/track`; `aggregate()` folds them into
  daily rows and calls `fn_analytics_ingest` once. No raw events are stored.

## Business rules

- **Who can do what:** Website view is hidden from and guarded against CASHIER (`Sidebar.tsx`,
  `App.tsx`). DB: shop devices only (`device_auth.is_shop_device()` policies); anon has no access;
  `fn_web_place_order`, `fn_web_release_expired`, `fn_analytics_ingest` are service_role only.
- **Price:** variant web price → group web price → POS price (`resolvePrice`).
- **Stock shown:** fulfilment branch only (`web_settings.fulfilment_branch_id`, seeded to the
  Ethul Kotte branch). "Only N left" at or below `low_stock_threshold`; 0 = "Sold out" (still listed).
- **Status lifecycle:** `PENDING_PAYMENT` → `PLACED` → `CONFIRMED` → `PACKING` → `READY` →
  `DISPATCHED` → `DELIVERED` / `COLLECTED`; `CANCELLED` and `FAILED_DELIVERY` release stock through
  `fn_web_release_order`.
- **Attribution:** last non-direct touch within 7 days (`chooseLastTouch`); Meta ads are recognised
  by `utm_source=meta|fb|ig` with a paid medium or an `hl_ad` id.

## Actions & Tools

| Action / call | What it does | Backend touched |
|---------------|--------------|-----------------|
| `refreshWebsite()` | Loads variant links + last 100 web orders | `web_product_variants`, `web_orders` |
| `setProductOnWebsite(id, on)` | Publish / unpublish one POS product | RPC `fn_web_set_product_published` |
| `getProducts()` / `getProductBySlug()` / `getCollections()` (store) | Cached catalogue | `web_product_groups`, `web_product_variants`, `web_media`, `product_branch_stock` |
| `POST /api/track` (store) | Daily analytics roll-up | RPC `fn_analytics_ingest` |
| `POST /api/revalidate` (store) | Refresh cached pages | Next.js cache tags |

## Gotchas

- `web/` is its own npm project (own lockfile, own tsconfig). The root `tsconfig.json` excludes it;
  its pure modules are unit-tested from the root suite (`tests/web/*`).
- `utils/webGrouping.ts` must stay in step with `fn_web_group_key`; `tests/webGrouping.test.ts`
  holds the shared examples.
- Ticking a group's checkbox publishes its variants one after another, not in parallel: the first
  call may create the group that the others join.

## Tests

| Path | Covered? | Test file |
|------|----------|-----------|
| Grouping rule (client copy) | Yes | `tests/webGrouping.test.ts` |
| Price / size order / stock label / product build | Yes | `tests/web/catalog-core.test.ts` |
| Visit source + last touch | Yes | `tests/web/attribution.test.ts` |
| Analytics roll-up | Yes | `tests/web/track-core.test.ts` |
| Place / complete / release order RPCs | Sandbox SQL assertions only (manual) | — (e2e spec needed: WEB-01) |
| POS "On website" tick | No | — |

---

- 2026-12-13 uncommitted — initial documentation (groundwork: migration 025, store scaffold, POS Website shell).
