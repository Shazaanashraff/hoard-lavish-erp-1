# Website (online store + POS Website section)

> The hoardlavish.com store (Next.js, `web/`) and the POS screen that runs it: which POS products
> are on sale online, and web orders. Same Supabase project and the same stock as the shops.
>
> Status: BUILT, not yet live-tested end to end (see Gotchas) · Last verified against code: 2026-12-20 · Commit: claude/pensive-pascal-nhjlau (home banner + "only N left" on top of feat/store-design)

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
| `components/Website/HeroTab.tsx` | POS **Home banner** tab: heading/text/button + up to 6 image/video slides (upload or paste a link) |
| `components/Website/UrgencyField.tsx` | The "Only __ left" box on each product row in the Products tab |
| `components/Website/ProductPageEditor.tsx` | POS **Products → Edit page**: a product page's name, web address, section, description, website/old price, "Details and care" rows, photos per colour (R2 upload or link) and categories; "Show this page" |
| `components/Website/CategoriesTab.tsx` | POS **Categories** tab: add/edit/delete `web_collections` (name, address, text, picture, shown, in the menu, order) |
| `web/lib/product-page-core.ts` | Pure rules for the two screens above (validation, slugs, details rows vs settings keys, photo limits/order) and the store's `displayDetails` |
| `services/db/webMedia.ts` | POS → R2 upload client (asks the store for a presigned link, shrinks big photos, PUTs the file) |
| `web/lib/hero-core.ts` | Pure hero rules: read/validate/save shape of the banner. Imported by the store, the POS editor and tests |
| `web/lib/media-core.ts`, `web/lib/r2.ts`, `web/app/api/media/sign/route.ts` | Upload rules (types, sizes, key names), R2 config + presigned PUT, and the route the POS calls |
| `web/components/hero-carousel.tsx` | Client carousel for the home hero (cross-fade, dots, swipe, pause) |
| `web/lib/home-content.ts` | Reads the `home_hero` content block (cached, tag `home`) |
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
| `web/components/bag-panel.tsx` | Slide-in bag (decision E2): opens on the header Bag link and 420 ms after an item lands |
| `web/lib/filter-core.ts`, `web/app/collections/collection-view.tsx` | Collection filters (E6): size, colour, price band, in stock |
| `web/components/recently-viewed.tsx` | "Recently viewed" row on product pages (E14), kept in the browser only |
| `web/components/loyalty-popup.tsx` | One-time loyalty pop-up (E7b): SMS code sign-in, then shows points |
| `web/lib/receipt-email.ts` | Order receipt email through Resend (`RESEND_API_KEY`, `RESEND_FROM`): cash/transfer orders on placement, PayHere on paid; Idempotency-Key per order |
| `web/components/analytics-tags.tsx` | GA4 + Clarity, loaded only when `NEXT_PUBLIC_GA4_ID` / `NEXT_PUBLIC_CLARITY_ID` are set |
| `web/scripts/scan-flow.mjs`, `web/lib/flow-manifest.json` | Preview-only product photos dropped into `web/public/flow/` (prompts: `docs/website/google-flow-prompts.md`) |
| `web/app/{icon,apple-icon,opengraph-image,twitter-image}.png`, `favicon.ico` | Brand icon ("HL") and link-share picture |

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
- **Product pages (POS).** Ticking "On website" creates the page (RPC) but leaves `web_product_groups.is_published` false, and the
  store lists only published pages. Products → **Edit page** (`fetchWebGroupPage` / `saveWebGroupPage`) or the row's **Show page**
  (`setWebGroupPublished`) turns it on. Saving writes the group row, replaces the page's `web_media` (removed photos deleted, the rest
  re-numbered per colour, at most 8 photos + 1 video per colour) and its `web_collection_items` (new categories appended at the end),
  then refreshes `catalog` + `product:<slug>`. `details` holds both the shopper's "Details and care" rows (string values) and settings
  (`urgencyLeft`, `_*` keys): `detailsWithRows` keeps the settings, `displayDetails` shows only the rows. Photo uploads go to R2 under
  `products/` (categories under `categories/`) through the same `/api/media/sign` route (`folder` in the body); without R2 the screen
  says so and a pasted https link works. Shop devices write these tables directly (025's "Shop devices manage" policy): no migration.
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
- **Home banner.** POS → Website → **Home banner** edits one `web_content_blocks` row (`placement = 'home_hero'`):
  `{ title, body, ctaLabel, ctaHref, intervalSec, slides: [{ kind: IMAGE|VIDEO, url, posterUrl?, alt? }] }`.
  Save → `saveWebHero` → `refreshStoreCache(['catalog','home'])`. The store (`getHomeHero` → `normalizeHero`) drops
  anything unsafe (non-https links, more than 6 slides) and falls back to the built-in banner. One slide = plain banner
  (a video loops); two or more = carousel (images change after `intervalSec`, a video moves on when it ends, a 45 s
  safety timer, paused while the tab is hidden or with reduced-motion; dots, swipe and a Pause button). Old rows with a
  single `videoUrl`/`posterUrl` still work. Slide links must be https (or a same-site file like `/preview/hero.mp4`, `isLocalMediaPath`).
  **Browsers cannot play HEVC**: a phone/Premiere `.mov` (HEVC, e.g. the shop's 2160×3840 banner clip) shows nothing. Upload H.264 MP4
  (ffmpeg: `-c:v libx264 -pix_fmt yuv420p -movflags +faststart`, ~1080 px wide). The preview catalogue plays `web/public/preview/hero.mp4`
  (the shop's own clip, 2.4 s, cut before its white "BUY 2 GET 3 FREE" end card) with `hero-poster.webp`.
- **Banner uploads.** POS → `POST <site_url>/api/media/sign { secret, contentType, size }` (same `revalidate_secret` as
  `/api/revalidate`, constant-time compare) → the store returns a 5-minute presigned R2 `PUT` link that pins the content
  type and length, plus the public URL → the POS `PUT`s straight to R2 (so no file passes through the store or Supabase).
  Objects are named `hero/<yyyymmdd>-<random>.<ext>` (nothing from the file name). Big photos are shrunk in the POS first
  (2400 px, WebP). Without the `R2_*` variables the route answers 503 and the POS says to paste a link instead.
- **Home page order** (`web/app/page.tsx`): hero → brand strip → Outfits lookbook → "Our recommendations" (8 in-stock
  products) → two mirrored offer banners → "How buying works" → floating testimonials → footer. The old Feature, "Most
  loved" strip, Collections tiles and Gift-card/Pick-up duo were taken off Home (still in git history).
- **Loader** (`components/loader.tsx` + the `.ld*` CSS): about 4.6 s, drawn in code. A hallway in thin black lines
  (wall segments whose top/bottom borders are the ceiling and floor lines) with 18 photos hung as posters on both walls;
  the camera walks toward a cartoon shop door (SVG outline, OPEN sign, Hoard Lavish sign above) while a counter at the
  bottom runs to 100. Posters are hinged at their near edge and turned out from the wall so they face you. The door
  swings open with a small overshoot; from then the doorway is a hole in the loader (an evenodd clip-path worked out
  each frame from the door's projected position), so the real home page shows through it, and walking through makes
  the hole fill the screen. The door leaf is drawn on its own layer (`.ld-fg`) above the loader so the hole doesn't cut it. Real CSS 3D:
  only the scene's translateZ changes per frame; wall segments behind the camera are hidden. `?loader` on `/` replays
  it, `?loader&slow` plays it five times slower.
- **Brand strip** (`components/brand-strip.tsx`): endless strip of brand names. Source: `web_content_blocks` placement
  `home_strip`, `data = { brands: string[] }`, cleaned by `normalizeBrands` (`web/lib/home-extras-core.ts`, max 12, no
  duplicates); with none stored it is `["Hoard Lavish"]`. **The POS editor for this is not built yet** (WEB-12).
- **Outfits lookbook** (`components/lookbook.tsx`, `outfit-figure.tsx`, `web/lib/outfits-core.ts`): standing figures on the
  page (no cards), numbered 01…, one larger feature figure under a brand note; the feature figure carries two "what he is wearing" tags (shirt, pant: name, colour, price, with a leader line to the garment; decoration only, the figure is the click target). `OUTFIT_SEEDS` pairs a shirt (slug + colour)
  with a pant (slug + colour); `resolveOutfits` keeps only pairs where both are published, the colour exists and is in stock,
  and a shirt photo exists. Click → side panel with both pieces (colour, size, link to each product page with
  `?color=`), total, and **Buy complete outfit** (adds both to the bag; needs both sizes). Every seed has a `cutout`
  (`web/public/models/outfit-o1…o7.webp`): ONE model (the owner's supplied model photo, turned into a full-length base image in Google Flow)
  dressed in each outfit, so the face and build match across all seven. They are AI-generated preview images (Google Flow,
  Nano Banana 2: base model + the NT shirt photo as references; each outfit has its own natural pose and slightly different
  hair). The images are NOT cut out: they are shot on the site cream **#F4F0E9** (`--color-cream`), colour-matched to exactly
  that, and framed 430×1300 (aspect 860:2600) with the edges faded into the cream, so they sit on any cream surface with
  no PNG. Every place that shows one must therefore have a `#F4F0E9` background (lookbook, buy panel, home offer banners
  in `app/page.tsx`); a different panel colour would show the photo as a box. The outfit images are AI likenesses of the
  supplied photo, so confirm the model agrees to this use. The drawn figure is still the fallback when a seed has no `cutout`.
  Replace the files with real photography on the same cream (same file names, 430×1300).
- **Header** (`components/site-header.tsx` → `header-shell.tsx`): the logo (links Home) on the left, then **Products · Bag · Orders**
  on the right (Orders → `/account`, which lists the signed-in customer's orders; Offers, Gift cards, Search and Track an order live
  in the footer and the phone menu). It slides up out of view while scrolling down (after 96 px, 8 px dead zone) and returns on any
  scroll up, on keyboard focus, and always near the top; stays while the phone menu is open. Hovering/focusing **Products** opens a
  bubble of every menu category (`collections.showInMenu` with at least one product: name, one-line description, piece count), each
  linking to `/collections/<slug>` (that collection's product list), plus "Shop everything" → `/collections`. Categories are the
  store's collections; there is no separate category field. The phone menu lists Products, every category, Offers and Gift cards.
  The bubble eases open (opacity + 0.5 s spring-out lift, items stagger in, visibility flips after the fade on close, 220 ms close delay).
  **Bag motion** (`components/bag-motion.ts`, `bag-link.tsx`): "Add to bag" (product page, Buy complete outfit) calls `flyToBag(button, {image|color})`:
  a small picture arcs from the button to the header Bag link (tracks it live, header is told to reappear via `hl:reveal-header`), then
  `hl:bag-landed` makes the bag glyph squash, its handle lift, a ring ripple, and the count roll up. No library (three.js would add ~170 KB
  for a 18 px icon); reduced-motion skips the flight.
- **Offer banners** (`components/offer-banners.tsx`, built in `app/page.tsx` → `Offers()`): up to three live **web** offers made in the POS
  (Settings → Offers), mirrored (picture left/words right, then the other way), all on the one cream surface: no divider and no dark panel.
  Headline = offer **name**, words = offer **note** (else `describeOffer`), chips = the **products ticked on the offer** (each links to
  its page), button = the stored text, always to `/offers`. Website-only extras are saved with the offer in the POS offer form
  ("Website banner" box) into `web_content_blocks`, placement `offer:<offerId>`, `data = { show, imageUrl, ctaLabel }`
  (`web/lib/offer-banner-core.ts`; `fetchWebOfferBanner` / `saveWebOfferBanner` in `services/db/web.ts`; saving refreshes tags
  `catalog, offers, home`). Picture order: the picture uploaded for the offer → one of nine stock pictures (`web/public/offers/*.webp`, AI-generated on the site cream: shirts on a rail, folded shirts, trousers, flat lay, and the model walking/leaning/seated/looking back; `OFFER_STOCK_IMAGES`, one picked per offer id by `stockImageFor`).
  An uploaded picture fades into the cream on the side that meets the words. `show = false` hides the offer from Home only
  (it still applies at checkout). No migration: it reuses `web_content_blocks`.
  **How buying works** (`components/how-it-works.tsx`): four steps + a video slot
  that plays one of two cuts by screen size (`components/how-video.tsx`, `matchMedia('(min-width: 768px)')`, only the matching file
  loads): `web/public/how/offer-purchase-desktop.mp4` (1440×990, browser window, mouse clicks) and `offer-purchase-phone.mp4`
  (1080×1350, phone frame, finger taps; the slot is 4:5 on phones), each 15 s H.264 with a poster. Both show buying with an offer
  (Offers → shirt → size M → Add to bag → bag shows "Offers (Linen week)" → checkout → Place order), made from real captures of the
  design preview. Re-render with `docs/website/how-video/render.py phone|desktop|both` (Pillow, numpy, ffmpeg, Inter) after the
  store's look changes; captures live next to it. `NEXT_PUBLIC_HOW_VIDEO_URL` (+ optional `NEXT_PUBLIC_HOW_POSTER_URL`) replaces both
  cuts with one file. With no video at all it plays a small step animation.
- **Slide-in bag** (`components/bag-panel.tsx`): a plain click on the header Bag link calls `openBag()` (event `hl:open-bag`) instead of
  going to /bag; modifier-clicks and the /bag and /checkout pages keep the normal link. It also opens 420 ms after `hl:bag-landed`, so
  the fly-to-bag motion finishes first. Lines come from `useQuote` (pick-up, cash) so offer savings show; delivery is left to checkout.
  Closes on route change, ESC or the backdrop, locks page scroll, never shows on /bag or /checkout.
- **Collection filters** (`lib/filter-core.ts`, pure; UI in `collection-view.tsx`): sizes in wearing order (S…XXL, then waist numbers),
  colours by how often they appear, only the price bands in use (under 4,000 / 4–6 / 6–8 / 8,000+). Size, colour and "in stock"
  must all hold on the SAME variant. Works on whatever products the page already loaded; no server call.
- **Recently viewed** (`components/recently-viewed.tsx`): localStorage `hl_recent_v1`, last 8 products, the product page shows up to 4 others.
- **Loyalty pop-up** (`components/loyalty-popup.tsx`): once per browser (`hl_loyalty_seen_v1`), 12 s after the first scroll past
  200 px; never on /checkout, /order, /account, /bag or for a signed-in customer (`loyaltyAction` in `app/actions/account.ts`). Phone →
  SMS code (same actions as /account) → points. Needs text.lk keys to send codes.
- **Analytics tags** (`components/analytics-tags.tsx`): GA4 and Clarity scripts only when their public ids are set and look valid.
- **Preview photos** (`lib/demo-catalog.ts` → `photosFor`): in demo mode a colour without a supplied photo uses
  `public/flow/products/<slug>-<colour>.webp` if present (listed in `lib/flow-manifest.json` by `npm run flow:scan`, which `npm run build`
  runs first), else the drawn placeholder. The live store ignores this folder: photos come from the POS.
- **Footer** (`components/site-footer.tsx`): newsletter + link columns on the left (on phones Shop and Help sit side by side and Visit is one row of links, to keep it low); on the right the model sits on a stool IN FRONT of the
  big "Hoard Lavish" wordmark (`web/public/models/footer-stool.webp`, 768×1376, lossless WebP **with alpha**). The image is absolutely
  positioned, so it adds no height. Upper 58 % keeps its backdrop colour-matched to the footer's **#151412** (`--color-ink`, so the footer
  background must stay `#151412`); the lower 42 % (legs, stool, shoes) is cut out so the wordmark letters show around him.
- **Testimonials** (`components/testimonials.tsx`): a vertical marquee like 21st.dev "Vertical Testimonials Marquee" (three
  columns scroll up/down in opposite directions, staggered, fade top and bottom; they keep moving on hover; one column on phones). Source: the owner's own quotes (placement `testimonials`, `data = { items: [{ quote, name, place }] }`,
  `normalizeTestimonials`, max 12), else `GOOGLE_REVIEWS` in `web/lib/home-extras-core.ts`: five real public Google reviews of
  the shop (Maps listing, 4.7 from 70, copied 2026-12-21; only five are visible without signing in). The header line
  "Rated 4.7 from 70 reviews on Google" is a typed constant (`GOOGLE_RATING`), so update it when the rating changes.
- **"Only N left".** `web_product_groups.details.urgencyLeft` (1–99) per website product, set in the Products tab.
  `availabilityLabel()` (catalog-core): sold out always wins; otherwise the number is shown **as typed**; with none the normal
  low-stock rule applies. Shown under the price on the product page (even before a size is chosen, hidden for a size that is
  itself out of stock) and under the price on product cards. No migration: it lives in the existing `details` JSON.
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
- **Urgency number is not stock.** The admin's number does not change, reserve or reflect stock; it is display only.
  It may be higher or lower than the real count (decision 2026-12-20: fully custom). Real stock 0 still shows Sold out.
- **Banner limits:** 1–6 slides, 3–20 s per image, https links only, button link = a site path (`/collections`) or https.
  Uploads: JPG/PNG/WebP/AVIF ≤ 8 MB, MP4/WebM ≤ 40 MB.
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
| `fetchWebHero / saveWebHero` | Read / save the home banner | `web_content_blocks` (placement `home_hero`) |
| `uploadWebMedia(file)` | Upload a banner image/video to R2 | store `/api/media/sign`, then R2 |
| `fetchWebUrgency / setWebUrgencyLeft(groupId, n)` | Read / set the "Only N left" number (merges into `details`) | `web_product_groups.details` |
| `setProductOnWebsite(id, on)` | Publish / unpublish one POS product | RPC `fn_web_set_product_published` |
| `getProducts()` / `getProductBySlug()` / `getCollections()` (store) | Cached catalogue | `web_product_groups`, `web_product_variants`, `web_media`, `product_branch_stock` |
| `POST /api/track` (store) | Daily analytics roll-up | RPC `fn_analytics_ingest` |
| `POST /api/revalidate` (store) | Refresh cached pages | Next.js cache tags |

## Gotchas

- **Look.** Colours are Tailwind tokens in `web/app/globals.css` (`cream`, `paper`, `ink`, `muted`, `line`, `line2`,
  `surf`, `goldl`, `gold`, `danger`); use them, not raw greys. Buttons: `.btn`, `.btn-line`, `.btn-cream`, `.btn-ghost`.
  The store stays light-only. The Home loader runs once per browser session (inline gate in `layout.tsx` sets
  `html[data-loader]`, removed after 6 s at worst; `/?loader` forces it). Products without photos show `Garment` (tint + line drawing).
- **Design previews.** `STORE_DEMO=1` with no `SUPABASE_URL` shows the sample catalogue; placing orders is refused. Sample offers
  (`DEMO_OFFER_RULES`: Linen week 15 % off, Any 2 tees for Rs 6,000) are listed on `/offers` and priced in the bag and checkout by the real engine.

- `web/` is its own npm project (own lockfile, own tsconfig). The root `tsconfig.json` excludes it;
  its pure modules are unit-tested from the root suite (`tests/web/*`).
- `utils/webGrouping.ts` must stay in step with `fn_web_group_key`; `tests/webGrouping.test.ts`
  holds the shared examples.
- Ticking a group's checkbox publishes its variants one after another, not in parallel: the first
  call may create the group that the others join.
- Run `npm run web:sync-offers` after any change to `utils/offers.ts` (`tests/web/offers-sync.test.ts` fails otherwise).
- The size chart numbers in `web/lib/size-chart.ts` are placeholders until the owner confirms them (or
  saves a `size_chart` content block). Policy page text comes from the Settings → Pages editor.
- **Banner uploads need one-time setup (owner):** an R2 bucket with a public domain, the five `R2_*` variables on the
  store (`web/.env.example`), and a bucket CORS rule that allows `PUT` with the `Content-Type` header from any origin
  (the POS is a desktop app, so its origin is not fixed; the presigned link is the guard). Until then use "paste a link".
  The presign + route were checked against a local server with dummy keys; **a real upload to R2 has not been run**.
- The POS CSP (`index.html`) now allows `https:` images/media (banner previews of pasted links) and `*.r2.cloudflarestorage.com` for uploads.
- The `home` cache tag is refreshed only by the POS Save; the hero is also cached for hours by itself.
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
| Outfit matching (published, colour, stock, photo, one feature) | Yes | `tests/web/outfits-core.test.ts` |
| Brand strip + testimonial cleaning | Yes | `tests/web/home-extras-core.test.ts` |
| Loader, lookbook panel, banners (visual) | No (checked by hand in Edge/Chromium) | add to `tests/e2e/` |
| Collection filters (size/colour/price/in-stock on one variant) | Yes | `tests/web/filter-core.test.ts` |
| Slide-in bag, loyalty pop-up, recently viewed (visual) | Checked by hand in Chromium 2026-12-22, no spec | — |
| Analytics roll-up | Yes | `tests/web/track-core.test.ts` |
| Order RPCs (place, complete, cancel, expiry, oversell, gift card + coupon give-back) | Sandbox SQL run 2026-12-20 + e2e spec (skips without `WEB_E2E_SERVICE_ROLE_KEY`) | `tests/e2e/web-orders.e2e.ts` |
| Order buttons + error wording | Yes | `tests/website-order-actions.test.ts` |
| Store pricing (offers → coupon → delivery → fees → gift card) | Yes | `tests/web/checkout-core.test.ts` |
| Offers engine copy in step with the POS | Yes | `tests/web/offers-sync.test.ts` |
| Size recommendation | Yes | `tests/web/size-chart.test.ts` |
| Banner rules (read/validate/save shape, legacy rows, limits, reorder) | Yes | `tests/web/hero-core.test.ts` |
| Upload rules + image shrink sizes | Yes | `tests/web/media-core.test.ts` |
| R2 presigned link (signed headers, no checksum params, no secret in link) | Yes | `tests/web/r2-presign.test.ts` |
| "Only N left" rule and parsing | Yes | `tests/web/catalog-core.test.ts` |
| Home banner tab UI (add link/upload, reorder, limits, save, discard) | Yes | `tests/website-hero-tab.test.tsx` |
| "Only N left" box | Yes | `tests/website-urgency-field.test.tsx` |
| Product page + category rules, details rows vs settings, upload folders | Yes | `tests/web/product-page-core.test.ts` |
| Edit page / Categories screens and their DB layer (UI) | No | — |
| Banner + urgency DB layer; upload client | Yes | `tests/website-hero-db.test.ts`, `tests/website-media-upload.test.ts` |
| Carousel in a real browser (auto-advance, dots, pause; desktop + mobile) | Checked by hand 2026-12-20, no spec | — |
| Banner / urgency through the real POS + store (Playwright, sandbox) | No | — |
| POS "On website" tick, Settings tab, order drawer UI | No | — |

---

- 2026-12-13 uncommitted — initial documentation (groundwork: migration 025, store scaffold, POS Website shell).
- 2026-12-20 feat/website-and-owner-pwa — store pages, checkout, SMS sign-in, PayHere, POS order lifecycle, Settings editor, new-order alert, held-for-web counts; 025 applied live.
- 2026-12-28 feat/pos-website-products — POS Edit page (text, price, details, photos per colour, categories, show page) and Categories tab; store hides settings keys from "Details and care"; uploads take a folder. No migration.
- 2026-12-28 feat/offer-motion — desktop header gets a Search link; checkout says "Pay at the shop" and "Free pick-up" when collecting.
- 2026-12-28 feat/offer-motion — loader rebuilt as the photo corridor (Dribbble reference), then as a poster hallway ending at a drawn shop door that opens onto the real page (his asks); order receipt email via Resend (off until keys are set); info page wording from the Shopify store in docs/website/page-copy-drafts.md.
- 2026-12-22 feat/offer-motion — slide-in bag, collection filters, recently viewed, loyalty pop-up, GA4/Clarity tags, brand icon + share picture, preview-only Flow photos, build runs `flow:scan`. No migration.
- 2026-12-20 claude/pensive-pascal-nhjlau — POS-editable home banner (image/video, carousel, R2 upload) and the admin "Only N left" number under products. No migration.

- **No page scrollbar.** `html { scrollbar-width: none }` + `::-webkit-scrollbar { display: none }` in `globals.css`: the page still scrolls (wheel, touch, keys).
