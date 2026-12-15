# Hoard Lavish Website: Architecture

> Status: **groundwork** · 2026-12-13 · Decisions: [01-DECISIONS.md](./01-DECISIONS.md)
> The visual design is not in yet; this covers structure, data and flows. Update this file in the
> same change as the code.

## 1. The pieces

```
                 hoardlavish.com (Next.js, web/, Vercel)
  shopper ──►  pages (ISR-cached)  ──►  server actions / route handlers
                                         │  service_role key (server only)
                                         ▼
                 Supabase (existing project, Free plan)
     POS tables (products, product_branch_stock, sales, customers, offers, …)
     web_* tables (catalogue grouping, media URLs, orders, coupons, …)
     analytics_* tables (daily roll-ups only)
     RPCs: fn_web_place_order · fn_web_complete_order · fn_web_release_order · fn_analytics_ingest
                                         ▲
                                         │  shop-device login (authenticated)
           POS (Electron + PWA)  ── Website section: orders, products, analytics, settings

  Media (videos/images) ── external storage + CDN, never Supabase Storage (egress)
  GA4 · Microsoft Clarity · Meta Pixel + CAPI · Search Console ── free, read back into the POS
```

## 2. Rules

1. **The POS stays the source of truth** for products, cost, price and stock. A product reaches the
   web only by being created in POS Inventory and ticked **On website**.
2. **Stock is changed only by RPCs.** The website never writes `product_branch_stock` directly.
3. **The service_role key lives only on the website server** (Vercel env var). Browsers never talk
   to Supabase directly; no anon access to any web table.
4. **Egress budget:** catalogue pages are statically generated and revalidated (ISR), so Supabase
   is read when content changes, not per visitor. Analytics arrive as batched increments. Realtime
   is enabled for `web_orders` only.
5. **Totals are computed on the server** (offers engine shared with the POS, coupons, additions,
   shipping); the database owns stock and snapshots product name/SKU/cost.

## 3. Data model (migration `025_web_store.sql`)

Prefixed tables in the same schema as the POS (`web_`, `analytics_`), not a separate schema: the
sandbox generator and the device-login checks are per schema, so prefixed tables get both for free.

| Area | Tables | Notes |
|------|--------|-------|
| Settings | `web_settings` (1 row) | fulfilment + pick-up branch (Ethul Kotte), low-stock threshold 5, 30-min reservation, size chart, size helper rules, WhatsApp/email |
| Catalogue | `web_product_groups`, `web_product_variants`, `web_media`, `web_collections`, `web_collection_items`, `web_content_blocks` | group = one product page; variant = one POS product row; media = URLs per colour |
| Customers | POS `customers` (+ `phone_verified_at`), `web_otp_codes`, `web_customer_sessions`, `web_customer_addresses`, `web_back_in_stock`, `web_newsletter` | one person across shop and web, matched by phone |
| Discounts | `web_coupons` (codes + automatic), `web_affiliates`, `web_checkout_additions`, `web_shipping_rates`; POS `offers` (+ `channels`) | nothing pre-set; admin creates |
| Gift cards | `gift_cards`, `gift_card_transactions` | shared: bought on web, redeemed in shop or online |
| Orders | `web_orders`, `web_order_items`, `web_order_events`, `web_stock_reservations`, `web_reviews` | attribution columns on every order |
| POS link | `sales.channel` ('POS'/'WEB'), `sales.web_order_id`, payment enum + COD/Koko/Gift Card, view `v_web_reserved_stock` | |
| Analytics | `analytics_daily_product/source/page/search`, `analytics_live_sessions`, `analytics_meta_daily`, `analytics_social_posts`, `analytics_search_console_daily`, `analytics_tracked_links` | daily roll-ups, no raw events |

### Grouping POS products into web products
`fn_web_group_key(name, size)` turns a POS name into a group key:
`NT RELAX PANT — Black / 32` → `NT RELAX PANT`; `02 LINEN PANT - M` → `02 LINEN PANT`;
`BASE SHORT M` (size M) → `BASE SHORT`. Ticking **On website** calls
`fn_web_set_product_published`, which finds or creates the group. On today's live catalogue this
gives **120 groups from 425 products**. Odd names (e.g. `STANDARD BAGGY PANTS` vs `STANDARD BAGGY
PANT`) are fixed by hand with `fn_web_move_variant` from the Website section.

## 4. Order and stock flow

```
place order (website server)
  └─ fn_web_place_order: lock stock rows by product id → check → decrement branch stock
       → reservation ACTIVE → stock_movements "Web order WEB-1001 reserved" → order + items
       → status PLACED (COD / transfer) or PENDING_PAYMENT (PayHere / Koko / MintPay, 30 min hold)
  └─ OUT_OF_STOCK:<product>:<available> if the last unit went to the till first

payment fails / 30 min pass / staff cancel / refused delivery
  └─ fn_web_release_order: reservation RELEASED, stock back, movement "released", event

dispatched (prepaid) · collected (pick-up) · delivered (COD)
  └─ fn_web_complete_order: one `sales` row (channel WEB, invoice = order number) + sale_items,
       reservation CONSUMED, loyalty (1 pt / Rs 10, minus points spent) — stock not touched again
```

Why decrement at order time: the POS already reads `product_branch_stock`, so a reserved unit
disappears from the till immediately with no POS change, and the till's offline queue can't oversell
it. "Reserved for web" is shown from `v_web_reserved_stock` (shelf count = stock + reserved).

Expired holds are released at the start of every `fn_web_place_order` call and by a scheduled job
(pg_cron every 5 minutes, to be added at go-live).

## 5. Analytics and attribution

| What | How | Where it lands |
|------|-----|----------------|
| Source of each visit (Meta ad, IG post, Google, direct, brand search, SMS, influencer) | UTM + `fbclid`/`gclid` + referrer, first and last touch kept in a cookie | `web_orders.source/medium/campaign/ad_id/attribution`, `analytics_daily_source` |
| Product engagement (views, time on page, video plays/seconds/completes, colour and size clicks, add to bag) | small client tracker → batched to a Next.js route → `fn_analytics_ingest` | `analytics_daily_product` |
| Pages, searches, live visitors | same tracker | `analytics_daily_page`, `analytics_daily_search`, `analytics_live_sessions` |
| Traffic and funnels (full detail) | GA4 | read via GA4 Data API into the POS |
| Heatmaps, recordings | Microsoft Clarity | linked from the POS |
| Search terms ("hoard lavish") | Search Console API | `analytics_search_console_daily` |
| Ad spend and results | Meta Marketing API, daily | `analytics_meta_daily` (+ expense "Meta Ads") |
| Organic post metrics | Instagram/Facebook Graph API, daily | `analytics_social_posts` |

UTM convention for ads: `utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.name}}
&utm_content={{ad.name}}&hl_ad={{ad.id}}`. Organic posts get links from the POS link builder
(`analytics_tracked_links`).

## 6. Website server (Next.js, `web/`)

- App Router, TypeScript, Tailwind. Server components read Supabase with the service key through
  `web/lib/supabase-server.ts` (marked `server-only`).
- Catalogue reads in `web/lib/catalog.ts`: published groups → their published variants → stock at
  the fulfilment branch → price (variant web price → group web price → POS price).
- Pages revalidate on a timer and on demand (the POS calls a revalidate hook after publishing).
- Phone sign-in: SMS code via text.lk from a server route, code stored hashed, then a long-lived
  httpOnly cookie session (`web_customer_sessions`), so the same browser is remembered.

## 7. POS Website section

Sidebar link **Website** (ADMIN/MANAGER) with tabs: Orders · Products · Collections · Customers ·
Discounts · Analytics · Content · Settings. Inventory gets an **On website** tick per product.
New orders arrive by realtime on `web_orders` with a sound and a badge.

## 8. Still open
Hosting choice for the shop (Vercel Hobby is non-commercial), media host (R2 vs Cloudinary), payment
gateway credentials, courier and shipping fees, COD rules: see
[02-FOLLOW-UP-QUESTIONS.md](./02-FOLLOW-UP-QUESTIONS.md).
