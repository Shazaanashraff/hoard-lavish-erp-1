# Website (online store + POS Website section)

> The hoardlavish.com store (Next.js, `web/`) and the POS screen that runs it: which POS products
> are on sale online, and web orders. Same Supabase project and the same stock as the shops.
>
> Status: BUILT, not yet live-tested end to end (see Gotchas) · Last verified against code: 2026-12-20 · Commit: feat/website-and-owner-pwa

Read this file (and `docs/fixes/website.md`) before editing this feature. Plan and decisions:
`docs/ecommerce/01-DECISIONS.md`, `docs/ecommerce/03-ARCHITECTURE.md`. If the code and this doc
disagree, **the code wins**: fix the doc in the same change.

---

## Key files

| File | Role |
|------|------|
| `components/Website/index.tsx` | POS UI entry point: Orders, Products ("On website"), Settings tabs |
| `components/Website/OrdersTab.tsx` + `orderActions.ts` | Orders list, detail drawer, and the buttons an order shows at each step (mirrors `fn_web_set_order_status`) |
| `components/Website/SettingsTab.tsx` | Store settings, delivery charges, coupons, checkout fees, policy pages |
| `services/db/web.ts` | POS DB layer: links, publish, orders + lifecycle RPCs, reserved stock, settings/rates/coupons/fees/pages, `refreshStoreCache` |
| `utils/webAlert.ts` | New-order chime (Web Audio) |
| `utils/webGrouping.ts` | Client copy of `fn_web_group_key`, used to preview product grouping |
| `supabase/migrations/025_web_store.sql` | All `web_*` / `analytics_*` tables and the `fn_web_*` RPCs (the real logic) |
| `web/lib/catalog.ts` + `web/lib/catalog-core.ts` | Store: cached catalogue reads (service_role) and the pure price/stock/grouping rules |
| `web/lib/attribution.ts`, `web/lib/track-core.ts`, `web/app/api/track/route.ts` | Visit source classification and the daily analytics roll-up |
| `web/app/api/revalidate/route.ts` | POS → store cache refresh (`REVALIDATE_SECRET`, CORS open: the secret is the guard) |
| `web/lib/checkout-core.ts`, `web/lib/orders.ts`, `web/lib/offers-core.ts` | Store pricing: the server re-prices every bag (offers → coupon → delivery → fees → gift card). `offers-core.ts` is GENERATED from `utils/offers.ts` by `npm run web:sync-offers` |
| `web/app/actions/*`, `web/lib/session.ts`, `web/lib/otp-core.ts`, `web/lib/sms.ts` | Server actions: quote, place order, SMS code sign-in (text.lk), order lookup, newsletter/back-in-stock/gift-card balance |
| `web/app/api/payhere/notify/route.ts`, `web/lib/payhere.ts` | PayHere hash + payment notification → `fn_web_mark_paid` |
| `web/app/{bag,checkout,order,track,account,search,offers,gift-cards,size-guide,wishlist,pages}` | Customer pages |
| `web/app/globals.css`, `web/components/{header-shell,site-footer,loader,garment,logo,icons}.tsx`, `web/app/page.tsx` | Store look (design board v3): colour tokens, Inter Tight / Inter, pill buttons, Home hero + loader, photo placeholders |
| `web/lib/home-content.ts` | Home hero text/video: `web_content_blocks` placement `home_hero` (read-only), else defaults / `NEXT_PUBLIC_HERO_VIDEO_URL` |
| `web/lib/demo-catalog.ts` | Sample catalogue for design previews: used only when `STORE_DEMO=1` and no Supabase keys are set |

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
- **Orders (store side).** The store server calls `fn_web_place_order` (service_role
  only): it locks the stock rows, takes the stock off `product_branch_stock` at the fulfilment
  branch and writes `web_stock_reservations`. PayHere/Koko/MintPay orders hold for 30 minutes
  (`PENDING_PAYMENT`); `fn_web_release_expired` returns the stock. `fn_web_complete_order` writes
  a `sales` row with `channel = 'WEB'` (no second stock move) and adds loyalty points (1 per Rs 10).
  The coupon use and the gift card amount are taken in the same transaction as the stock, and given
  back exactly once if the order is cancelled, expires or the delivery fails (`v_released` guard).
- **Order lifecycle (POS).** Website → Orders → click an order → buttons from `availableActions`.
  `fn_web_set_order_status` owns the rules and refuses anything else with `BAD_TRANSITION`; nothing is
  dispatched or handed over unless it is paid or cash-on-delivery (`NOT_PAID`). A prepaid order becomes
  a POS sale when dispatched/collected, a COD order when delivered (its cash is marked collected).
  Bank-transfer orders stay unpaid until staff press **Mark paid** (`fn_web_mark_paid`).
- **New-order alert.** `StoreContext` subscribes to `web_orders` (INSERT/UPDATE only: tiny egress). An
  INSERT plays a chime and raises the badge on the Website menu item for non-cashier roles; opening the
  Website view clears it.
- **Held for web.** `v_web_reserved_stock` (active reservations). Inventory shows "N held for web" under
  the branch stock. The branch stock number already has these units taken off at order time.
- **Cache refresh.** After publishing a product, settings/rates/coupons/fees/pages, and order actions the
  POS posts to `<site_url>/api/revalidate` using `web_settings.site_url` + `revalidate_secret`
  (`refreshStoreCache`; best effort, the store also revalidates on its own timers). The POS CSP allows
  `*.vercel.app` and `hoardlavish.com`.
- **Payments.** COD and bank transfer always; PayHere only when `PAYHERE_MERCHANT_ID` + `PAYHERE_SECRET`
  are set on the store (outgoing hash and `md5sig` check on the notification). Koko and MintPay are not
  offered yet.
- **Sign-in.** Phone + SMS code (text.lk). The code is stored only as an HMAC, valid 10 minutes, 5
  attempts, rate-limited per phone and per IP. The browser keeps a hashed-token session cookie.
- **Store reads.** The Next.js server uses the service_role key (`server-only`), `SUPABASE_DB_SCHEMA`
  picks `public` or `sandbox`. Catalogue functions are `'use cache'` with tag `catalog`; the POS
  calls `/api/revalidate` after changes (wired: see Cache refresh).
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
  `DISPATCHED` → `DELIVERED` (delivery) or `READY` → `COLLECTED` (pick-up); `CANCELLED` (until READY)
  and `FAILED_DELIVERY` release stock through `fn_web_release_order`. Read-only owner logins are refused
  by `device_auth.assert_shop_writer()` inside every shop-callable RPC.
- **Offers on the web:** only offers whose `channels` include `WEB`; the engine is the POS one.
- **Money rule:** the browser sends only product ids, quantities and codes; every price is recomputed
  on the server.
- **Attribution:** last non-direct touch within 7 days (`chooseLastTouch`); Meta ads are recognised
  by `utm_source=meta|fb|ig` with a paid medium or an `hl_ad` id.

## Actions & Tools

| Action / call | What it does | Backend touched |
|---------------|--------------|-----------------|
| `refreshWebsite()` | Loads variant links + last 100 web orders | `web_product_variants`, `web_orders` |
| `setWebOrderStatus / markWebOrderPaid` | Move an order along its life | RPC `fn_web_set_order_status` / `fn_web_mark_paid` |
| `fetchWebReservedStock()` | Units held for unfinished web orders | view `v_web_reserved_stock` |
| `saveWebSettings / *WebShippingRate / *WebCoupon / *WebAddition / saveWebPage` | Settings tab saves | `web_settings`, `web_shipping_rates`, `web_coupons`, `web_checkout_additions`, `web_content_blocks` (placement `page:<slug>`) |
| `setProductOnWebsite(id, on)` | Publish / unpublish one POS product | RPC `fn_web_set_product_published` |
| `getProducts()` / `getProductBySlug()` / `getCollections()` (store) | Cached catalogue | `web_product_groups`, `web_product_variants`, `web_media`, `product_branch_stock` |
| `POST /api/track` (store) | Daily analytics roll-up | RPC `fn_analytics_ingest` |
| `POST /api/revalidate` (store) | Refresh cached pages | Next.js cache tags |

## Gotchas

- **Look.** Colours are Tailwind tokens in `web/app/globals.css` (`cream`, `paper`, `ink`, `muted`, `line`, `line2`,
  `surf`, `goldl`, `gold`, `danger`); use them, not raw greys. Buttons: `.btn`, `.btn-line`, `.btn-cream`, `.btn-ghost`.
  The store stays light-only. The Home loader runs once per browser session (inline gate in `layout.tsx` sets
  `html[data-loader]`, removed after 6 s at worst). Products without photos show `Garment` (tint + line drawing).
- **Design previews.** `STORE_DEMO=1` with no `SUPABASE_URL` shows the sample catalogue; placing orders is refused.

- `web/` is its own npm project (own lockfile, own tsconfig). The root `tsconfig.json` excludes it;
  its pure modules are unit-tested from the root suite (`tests/web/*`).
- `utils/webGrouping.ts` must stay in step with `fn_web_group_key`; `tests/webGrouping.test.ts`
  holds the shared examples.
- Ticking a group's checkbox publishes its variants one after another, not in parallel: the first
  call may create the group that the others join.
- Run `npm run web:sync-offers` after any change to `utils/offers.ts` (`tests/web/offers-sync.test.ts` fails otherwise).
- The size chart numbers in `web/lib/size-chart.ts` are placeholders until the owner confirms them (or
  saves a `size_chart` content block). Policy page text comes from the Settings → Pages editor.
- **Not yet verified end to end:** the store has never run against a database here (no service-role key
  on the dev machine). The order RPCs were verified in the sandbox with SQL; the pages build clean.
  Put `SUPABASE_SERVICE_ROLE_KEY` etc. in `web/.env.local` (see `web/.env.example`) and place a test
  order against `SUPABASE_DB_SCHEMA=sandbox` before launch.

## Tests

| Path | Covered? | Test file |
|------|----------|-----------|
| Grouping rule (client copy) | Yes | `tests/webGrouping.test.ts` |
| Price / size order / stock label / product build | Yes | `tests/web/catalog-core.test.ts` |
| Visit source + last touch | Yes | `tests/web/attribution.test.ts` |
| Analytics roll-up | Yes | `tests/web/track-core.test.ts` |
| Order RPCs (place, complete, cancel, expiry, oversell, gift card + coupon give-back) | Sandbox SQL run 2026-12-20 + e2e spec (skips without `WEB_E2E_SERVICE_ROLE_KEY`) | `tests/e2e/web-orders.e2e.ts` |
| Order buttons + error wording | Yes | `tests/website-order-actions.test.ts` |
| Store pricing (offers → coupon → delivery → fees → gift card) | Yes | `tests/web/checkout-core.test.ts` |
| Offers engine copy in step with the POS | Yes | `tests/web/offers-sync.test.ts` |
| Size recommendation | Yes | `tests/web/size-chart.test.ts` |
| POS "On website" tick, Settings tab, order drawer UI | No | — |

---

- 2026-12-13 uncommitted — initial documentation (groundwork: migration 025, store scaffold, POS Website shell).
- 2026-12-20 feat/website-and-owner-pwa — store pages, checkout, SMS sign-in, PayHere, POS order lifecycle, Settings editor, new-order alert, held-for-web counts; 025 applied live.
