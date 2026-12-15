# Hoard Lavish Website + Ads: Planning Questions

> Status: **Round 1 answered 2026-12-13.** Answers: [01-DECISIONS.md](./01-DECISIONS.md) ·
> open items: [02-FOLLOW-UP-QUESTIONS.md](./02-FOLLOW-UP-QUESTIONS.md) · Written 2026-12-13
> Scope: the new Next.js store that replaces Shopify on hoardlavish.com, its admin inside the POS,
> website analytics and attribution, and Meta ads run by Claude.
> Nothing here is decided yet. Once you have answered, I turn the answers into the plan documents
> (architecture, data model, phases) and we build phase by phase.

## How to answer

- Each question has an ID (`B3`) and, where it helps, lettered options. **★ marks my recommendation.**
- Reply in chat as short as you like: `B3: b`, `B4: ★`, `C1: a, but only Mount Lavinia`. Answering ★ for
  a whole section is fine (`Section D: all ★`).
- "Don't know yet" is a valid answer. I will mark it open and not guess.
- You don't have to do all of it at once. Sections **A, B, C, J and M** block the architecture, so
  those first, please.

---

## 0. What I found in the POS that shapes these questions

These are facts from the code today, not proposals:

1. **There is no parent product.** The variation builder saves every colour/size as its own
   `products` row ("NT Relax Pant — Black / 32"), each with its own SKU, barcode and stock. A website
   needs one product page with a size/colour picker, so we need a grouping layer on top.
2. **There are no product images in the database.** Migration `002_remove_image_urls` took them out.
   Photos and videos will need a new home.
3. **The database is locked to registered shop devices** (migrations 023/024). The public key alone
   is refused. A public website can't talk to it the way the tills do, so the website gets its own
   server-side access and its own tables. That fits your "keep the tables separate" rule.
4. **Stock is per branch** (`product_branch_stock`) and branch stock is the source of truth. The
   website must take stock from somewhere specific (see section C).
5. **Inventory stock writes are not atomic** (only sales go through the atomic `fn_complete_sale`
   RPC). With online orders arriving at any moment this race gets worse, so website orders must
   reserve and deduct stock through a database function.
6. **Payment methods already include** COD, PayHere, Online Transfer and MintPay, so it looks like
   online orders are keyed into the POS by hand today.
7. **Offers already exist** in the POS (Buy X Get Y, % off, bundle price) and the Shopify site runs
   the same kind (Buy 2 Free 2, Buy 2 Free 3).
8. **Egress is the project's primary cost goal** (`docs/EGRESS_OPTIMIZATION.md`). Website traffic,
   analytics events and video would all hit that if stored in or served from Supabase.
9. **SMS via text.lk already works** and could send order updates.
10. **The current Shopify store:** LKR, about 16 collections (Chino Pants, NT Relax Pants, NT Shirt
    Longsleeve, POLO T-shirts, Surplus, Ultimate Cargo, Perfumes, ...), customer login, newsletter,
    a chino size guide, privacy/refund/shipping policies, Instagram, Facebook and TikTok links.
    (Shopify rate-limited me, so I could not read the full product list yet.)

---

## A. Project setup, hosting and timeline

**A1. Where does the website code live?**
a) ★ A new folder in this repo (`web/`), sharing types and the Supabase migrations with the POS
b) A separate GitHub repository
c) Other

**A2. Hosting for the Next.js site?**
a) ★ Vercel (Next.js runs best there; I can see a Vercel account is connected)
b) Cloudflare
c) A server/VPS you already have
d) Other

**A3. Which Supabase project?** You said the existing one with separate tables. Confirm:
a) ★ Same project, new `web` schema (orders, carts, web customers, content) plus a separate
   `analytics` schema, POS tables untouched except stock
b) Same project, `web_`-prefixed tables in `public`
c) A second Supabase project for the website

**A4. What Supabase plan are you on** (Free / Pro / Team)? This decides how much analytics data and
traffic we can afford to keep in it.

**A5. Domain:** is it `hoardlavish.com`? Who controls the DNS (Shopify, GoDaddy, Cloudflare,
someone else), and do you have the login?

**A6. When does the Shopify subscription renew,** and is there a hard date the new site must be live?

**A7. Is there a monthly budget ceiling** for running costs (hosting, video hosting, analytics,
courier API, email)? Rough number is fine.

**A8. Who else works on this?** (A designer, a photographer/videographer, the client's staff who will
manage orders.) Who signs off each phase: you or the client?

**A9. Is "the client" the Hoard Lavish owner and you the developer?** I want to know who I am writing
the admin and the reports for.

---

## B. Catalogue and product data

**B1. Grouping variants into one website product.** Each colour/size is a separate POS product today.
a) ★ Add a "website product" (style) layer: one web product groups many POS products as its
   variants. The POS keeps working exactly as now.
b) Change the POS itself to have real parent products and variants (bigger change, touches POS,
   inventory, offers, CSV import)
c) Other

**B2. Should every POS product appear on the website automatically,** or does someone pick what to
publish?
a) ★ Nothing is public until it is published from the POS Website section
b) Everything with stock is published automatically
c) Published automatically per category

**B3. Should the website show a variant that has 0 stock?**
a) ★ Show it greyed out ("Sold out"), with an optional "notify me when back"
b) Hide it
c) Allow pre-order / backorder

**B4. Website-only content per product:** which of these do you want? (pick all)
title different from POS name · long description · fabric/material · care instructions · fit notes ·
model size worn · size chart · tags · SEO title/description · "complete the look" related products ·
badges (New, Bestseller, Low stock)

**B5. Price on the website:**
a) ★ Same as the POS price always
b) A separate website price allowed per product
c) Compare-at price ("was Rs 6,990, now Rs 5,490") as well

**B6. Collections/categories:** the website menu today has 16 Shopify collections; the POS has
categories and brands.
a) ★ Website collections are their own list (hand-picked or rule-based like "category = Chino"),
   managed in the POS Website section
b) Use POS categories as the website menu directly

**B7. Perfumes and other non-clothing items:** are there products with no size/colour (single
variant)? Any products that need special handling (gift cards, bundles, accessories)?

**B8. Where are the product photos now?** Only on Shopify, or do you have originals? Should I
download all Shopify images and videos into the new site during migration?

**B9. Size guides:** one per category (Chino, Shirts, Polo, Cargo) or one per product? Do you want a
"find my size" helper (height/weight → recommended size)?

**B10. Barcodes/SKUs:** should SKUs be visible to shoppers? (Usually not.)

**B11. Gift cards / store credit:** needed on the website? Usable in store too?

---

## C. Stock and fulfilment (blocks the architecture)

**C1. Which stock does the website sell from?**
a) A dedicated **"Website / Warehouse" branch** with its own stock; staff transfer stock to it with the
   existing transfer feature
b) **Pooled**: the website sells the total of all branches and staff pick which branch ships
c) ★ **Pooled with a priority list**: website shows the total, order is auto-assigned to the first
   branch that has every item (staff can re-assign)
d) Only one specific existing branch (which?)

**C2. Which branches exist today, and which can pack and ship online orders?**

**C3. When does stock leave the shelf?**
a) ★ Reserved the moment the order is placed (so the POS can't sell the last unit), deducted when the
   order is packed/dispatched, released if the order is cancelled or payment fails
b) Deducted immediately at order time
c) Deducted only when dispatched (risk of overselling)

**C4. How long is an unpaid online-payment order held** (customer abandoned PayHere)? ★ 30 minutes,
then reserved stock is released.

**C5. Click & collect** (order online, pick up in a shop)? If yes, which branches?

**C6. If a staff member sells the last unit in the shop at the same second as a website order,** who
wins? ★ The database decides atomically; the loser gets "sorry, just sold out" (web) or a
"reserved for online order" warning (POS).

**C7. Should the POS show "reserved for web orders" quantities** next to branch stock in Inventory
and at the till?

**C8. Low stock on the website:** show "Only 2 left" when stock ≤ N? What N?

---

## D. Pricing, offers and discounts

**D1. POS offers on the website:**
a) ★ The same offers engine (`utils/offers.ts`) runs on the website, with a per-offer switch:
   POS only / Website only / Both
b) Separate website-only promotions

**D2. Coupon codes** (e.g. `WELCOME10`)? Per-customer limits, expiry, minimum spend, first-order only?

**D3. Automatic discounts** like free shipping over Rs X, or % off the first order for newsletter
sign-ups?

**D4. Influencer / affiliate codes** that track who brought the sale (ties into attribution, M)?

**D5. Tax:** are prices VAT-inclusive? Is the business VAT-registered? The POS has a tax rate
setting; what is it today?

**D6. Can a discount stack with an offer** (Buy 2 Free 2 + a coupon)? ★ No, unless the coupon says so.

---

## E. Storefront and experience

**E1. Pages you want at launch** (pick all): Home · Collection pages · Product page · Search ·
Bag/cart · Checkout · Order confirmation · Order tracking (no login) · Account (orders, addresses) ·
Wishlist · About · Contact · Store locator (branches) · Size guide · FAQ · Shipping / Returns /
Privacy / Terms · Lookbook / campaign pages · Blog

**E2. The "physical bag" idea:** do you picture
a) ★ A shopping bag on screen (branded paper bag) that items visibly drop into, opening into a slide-in
   panel that still works like a normal cart
b) A full 3D/immersive bag (heavier, slower on phones)
c) Wait for your designs

**E3. Video per variation:** for each colour (not each size, I assume), a short clip of a model walking
in wearing it.
- E3a. Video **instead of** photos, or video first and photos as well? ★ Video first, photos as
  fallback and for Google/Meta product feeds, which need images.
- E3b. Who makes the videos: a real shoot, or AI-generated from product photos? (I have AI video
  tools connected that could draft them; it's a cost and quality question.)
- E3c. Roughly how many colours across the catalogue (that's how many clips)?
- E3d. Video hosting: ★ a video service (Mux, Bunny Stream or Cloudflare Stream) with adaptive
  streaming, not Supabase Storage (egress cost).

**E4. Design:** you will send designs. Do you already have a brand guide (logo files, fonts,
colours)? Is the look closer to minimal luxury, streetwear, or something else?

**E5. Search:** simple search by name/category is enough, or do you want typo-tolerant instant search
with filters (size, colour, price, fit)?

**E6. Filters on collection pages:** size · colour · price · fit · fabric · in stock only. Which?

**E7. Product reviews and ratings?** If yes, only from verified buyers? Photo reviews?

**E8. Languages:** English only, or Sinhala/Tamil as well?

**E9. Currency:** LKR only, or show USD for overseas visitors?

**E10. Ship overseas?** (Changes payments, shipping, tax.)

**E11. WhatsApp chat button** on the site? Which number?

**E12. Newsletter / email capture pop-up?**

**E13. "Notify me when back in stock"** by SMS, email or WhatsApp?

**E14. Recently viewed / "you may also like"** recommendations?

**E15. Mobile share:** most traffic from Meta ads will be on phones. Should I design mobile-first and
treat desktop as secondary? ★ Yes.

**E16. An installable app feel (PWA)** or a native app later?

---

## F. Customer accounts and CRM

**F1. Accounts:**
a) ★ Guest checkout allowed; optional account
b) Account required to order

**F2. Sign-in method:** ★ phone number + SMS OTP (text.lk, already set up) · email + password ·
email magic link · Google · Facebook. Pick any.

**F3. Link web customers to POS customers?** ★ Yes, matched by phone number, so one person has one
history, one total spent and one loyalty balance across shop and web.

**F4. Loyalty points:** earn on web orders? Redeem on the web? Same rate as in store? (What is the
POS rate today?)

**F5. Should web customers be included in the existing SMS campaigns** (with opt-out)?

**F6. Saved addresses, order history, re-order** in the account?

**F7. Import existing Shopify customers** (names, emails, phones, addresses, order counts)? They would
need to reset/verify their login.

---

## G. Checkout and payments

**G1. Payment methods at launch** (pick all): COD · PayHere (cards) · Koko (BNPL) · MintPay (BNPL) ·
bank transfer with slip upload · card on delivery · others?

**G2. Which gateway accounts do you already have** (merchant IDs)? Are they on the Shopify site now?

**G3. COD rules:** limit by order value? Extra COD fee? Block COD for customers who refused delivery
before? Allowed island-wide?

**G4. Bank transfer:** customer uploads a slip, staff confirm in the POS before packing? ★ Yes.

**G5. Order confirmation for COD:** should staff phone/WhatsApp to confirm before dispatch (common in
LK to cut fake orders)? ★ Yes, as an order status step.

**G6. Invoice:** emailed PDF, SMS link, printed in the parcel, or all? Same invoice numbering as the
POS or a separate `WEB-` series? ★ Separate series.

**G7. Checkout fields:** name, phone, email (required?), address, city, district, postal code,
landmark, delivery notes. Anything else?

**G8. Abandoned checkout recovery:** send an SMS/email reminder after N hours?

---

## H. Delivery and shipping

**H1. Which courier(s) do you use now?** (Koombiyo, Domex, Pronto, Prompt Xpress, Citypak, Trans
Express, Grasshoppers, own riders?)

**H2. Courier integration:**
a) ★ Phase 1 manual (staff enter tracking number); Phase 2 API (create waybill, print label, pull
   delivery status, COD remittance)
b) API from day one

**H3. Shipping fees:** flat rate, by district (Colombo vs outstation), by weight, free over a threshold?
Give me the current rules.

**H4. Same-day / express delivery in Colombo?**

**H5. Delivery time promise** shown on the site (e.g. "2–4 working days")?

**H6. Customer tracking page:** our own page showing status + courier link? ★ Yes, no login needed
(order number + phone).

---

## I. Order management in the POS

**I1. Order statuses.** Proposed:
`Pending payment → Placed → Confirmed → Packing → Ready → Dispatched → Delivered`, plus
`Cancelled`, `Returned`, `Refunded`, `Failed delivery`. Add, remove or rename?

**I2. Who handles web orders?** All staff, or only some roles? Should cashiers see them?

**I3. New-order alert in the POS:** sound + badge + desktop notification? On every till or only at the
branch assigned to the order?

**I4. Printing:** packing slip, shipping label and invoice from the POS on the existing thermal
printer, an A4/A5 printer, or both?

**I5. Picking:** scan each item's barcode when packing to confirm the right size/colour? ★ Yes,
reusing the POS scanner.

**I6. Edits after ordering:** can staff change items/address/size on an order? Can the customer cancel
online before dispatch?

**I7. Returns and exchanges for web orders:** by courier, in store, or both? How many days? Does it
reuse the POS exchange flow? Refund to original payment, bank transfer, store credit?

**I8. Failed delivery / refused COD:** stock comes back into which branch? Who pays the courier fee?

**I9. Should a completed web order become a normal POS sale record** (so every existing report counts
it), tagged as channel = Website? ★ Yes: one `sales` row with `channel = 'WEB'`, created through the
same atomic RPC when the order is dispatched/delivered.

**I10. Customer notes and internal staff notes on orders?** Order activity timeline (who did what)?

---

## J. Where the website admin lives in the POS (blocks the architecture)

**J1. Navigation.** You suggested a sidebar link or the branch switcher.
a) ★ A **"Website"** sidebar link with tabs: Orders · Products (publish, media, content) ·
   Collections · Customers · Discounts · Analytics · Ads · Content (banners, pages) · Settings.
   Plus, if C1 = dedicated branch, "Website" also appears in the branch switcher so Inventory and
   stock transfers work for it like any branch.
b) Only as a branch in the branch switcher (the existing screens filter to web)
c) Both, but a different split (tell me)

**J2. Roles:** who sees what? Proposal: ADMIN everything; MANAGER orders + products + analytics;
CASHIER only order packing at their branch; ads and spend ADMIN only. Do you want a new role
(e.g. `WEB_MANAGER`, `MARKETING`)?

**J3. Should the website admin also work from a phone/browser** (the POS has a web build), or only in
the Electron app on the tills?

**J4. Banners and homepage content:** edited from the POS (upload banner, set link, schedule start/end)?
★ Yes.

---

## K. Reports and accounting

**K1. Dashboard:** show a channel split (Shop vs Website) on every KPI and chart, or a separate Website
dashboard, or both? ★ Both: a channel filter on the existing dashboard + a dedicated Website tab.

**K2. When does a web sale count as revenue?** At order placed, at payment received, at dispatch, or
at delivery? (Matters most for COD.) ★ Delivered for COD, paid for prepaid, with "pending revenue"
shown separately.

**K3. Ad spend as an expense:** pull daily Meta spend into Accounting automatically as an expense
category "Meta Ads"? ★ Yes.

**K4. Other web costs to track:** courier fees, payment gateway fees (PayHere %), packaging, COD
remittance shortfalls, hosting. Automatic where possible, manual otherwise?

**K5. COD reconciliation:** a report of "courier collected X, remitted Y, outstanding Z"?

**K6. Profit per order** (price − cost − discount − shipping − gateway fee − attributed ad cost)?

**K7. Day End Report PDF:** include website orders/revenue? Per branch or as its own section?

**K8. Exports:** CSV/Excel/PDF for which reports?

---

## L. Notifications and messages

**L1. Customer notifications** for order placed / confirmed / dispatched (with tracking) / delivered /
cancelled: by SMS (text.lk) · email · WhatsApp. Which for which?

**L2. Email sender:** do you have a business email domain (e.g. orders@hoardlavish.com)? Do you need
me to set up an email service (Resend, SES, etc.)?

**L3. WhatsApp Business API** for messages, or just a click-to-chat link?

**L4. Staff notifications** outside the POS (e.g. SMS/WhatsApp to the owner for orders over Rs X,
daily summary)?

---

## M. Website analytics and attribution (blocks the architecture)

**M1. Tracking approach.**
a) ★ **Our own first-party tracking** (events go to our server, stored in our database, shown in the
   POS) **plus** Meta Pixel + Meta Conversions API (so Meta can optimise ads) **plus** GA4 as a
   free backup. Optional Microsoft Clarity for free heatmaps/session replays.
b) Only third-party tools (GA4, Meta, Clarity) and the POS reads their APIs
c) Only our own tracking

**M2. Where the raw event data is stored.** Page views and scroll/dwell events are high volume.
a) ★ Raw events in a cheap event store (e.g. a separate analytics schema with daily roll-ups and raw
   data deleted after N days, or a service like PostHog/Tinybird), and only **daily summaries** in
   Supabase for the POS to read (protects egress)
b) Everything in Supabase
How long should raw data be kept? ★ 90 days raw, summaries forever.

**M3. Traffic sources to separate.** Confirm this list:
Meta paid ads (per campaign / ad set / ad) · Instagram organic posts/stories/bio link · Facebook
organic · TikTok · Google organic search · Google paid · direct / typed URL · searched "Hoard Lavish"
(brand search) · WhatsApp shares · SMS campaign links · influencer/affiliate codes · QR codes in store.
Anything to add?

**M4. Brand search vs other search:** Google does not tell websites the search words any more. The
reliable way is Google Search Console (shows which queries brought clicks). Can you verify the domain
in Search Console? ★ Yes, and I pull its data into the POS.

**M5. Organic Instagram posts:** to tell "came from post X" apart, every link you share needs a
tracked link (UTM / short link). Do you want a **link builder in the POS** that makes a tracked link
per post, story, influencer and SMS? ★ Yes.

**M6. Attribution rule** when someone sees an ad, comes back later by searching, then buys:
a) ★ Last non-direct click (credit goes to the ad if they came back by typing the URL), with a 7-day
   click / 1-day view window like Meta's default, and a "first touch" view as well
b) Last click only
c) Show Meta's own numbers only

**M7. Product engagement metrics you want** (pick all): views per product · time on product page ·
video watch time / % watched per variant video · which variant colour gets clicked · add-to-bag rate ·
bag → checkout → purchase funnel · scroll depth · exit page · searches with no results · size picked
most · "added to bag but not bought" products.

**M8. "Where on the page people look longest":** do you mean
a) time per page/product (easy, our tracking),
b) heatmaps of where they click/scroll on a page (Clarity or PostHog),
c) session recordings you can replay?

**M9. Live view:** "people on the site right now" counter in the POS? ★ Yes, cheap to do.

**M10. Cookie/consent banner:** Sri Lanka's Personal Data Protection Act (PDPA) applies, and Meta asks
for consent handling. Show a consent banner and only fire ad pixels after "accept"? ★ Yes.

**M11. How fresh must POS analytics be?** Live, hourly, or daily? ★ Today's numbers live/near-live,
history daily.

---

## N. Meta and social data

**N1. Accounts:** do you have Meta Business Manager, an Ad Account, a Facebook Page and an Instagram
Business/Creator account, all owned by the business? Who is admin?

**N2. Is a Meta Pixel / dataset already set up** on the Shopify site? If yes, keep the same pixel ID
so ad learning history is kept. ★ Keep it.

**N3. Organic insights per post** (reach, impressions, likes, comments, shares, saves, video views,
profile visits, link clicks) for Instagram and Facebook: wanted in the POS? ★ Yes, synced daily via
the Graph API.

**N4. TikTok** organic/ads data as well, or Meta only for now?

**N5. Ads data in the POS:** spend, impressions, reach, frequency, CPM, CTR, clicks, cost per result,
video views (3s/ThruPlay), ROAS per campaign/ad set/ad, **matched with our own website sales**
(so "Ad X: Meta says 12 purchases, our orders say 9, revenue Rs 54,000"). Confirm.

**N6. Product catalogue feed to Meta** (for Advantage+ catalogue ads and Instagram Shopping tags)?
★ Yes, generated automatically from published web products.

**N7. Instagram/Facebook Shop** checkout pointing to the new site?

---

## O. Ad management through Claude

**O1. Meta MCP:** which one will you connect (official Meta MCP, a community one, or the one already
showing in my tools)? I'll check what it can do (create campaigns, upload creatives, read insights)
before we plan the workflow.

**O2. Approval before anything spends money.** I will not publish or raise a budget without your
explicit OK in chat. Proposed flow: I build everything as **paused drafts**, show you a summary
(objective, audience, placements, daily budget, total cap, creative, copy, link), you say yes,
then I switch it on. OK? Any amount under which you'd allow me to act without asking? ★ None:
always ask.

**O3. Budgets:** monthly ad budget? Max daily budget per campaign? Should the POS enforce a hard cap?

**O4. Default targeting:** country Sri Lanka only? Specific cities/districts (delivery areas)? Age
range? Gender (menswear focus)? Languages? Interests? Use lookalikes of past buyers? Exclude existing
buyers from prospecting?

**O5. Objectives you plan to run:** Sales (website purchases) · Traffic · Engagement · Awareness ·
Messages (WhatsApp/Messenger) · Catalogue sales · Retargeting (viewed/added-to-bag, not bought).

**O6. Creatives:** you supply posts/videos; should I also write ad copy and headlines, make variants
for A/B tests, and resize for Reels/Stories/Feed? Generate creatives with AI tools?

**O7. Naming convention** for campaigns/ad sets/ads, so reports group cleanly? ★ I'll propose one:
`HL_<Objective>_<Product/Collection>_<Audience>_<YYMMDD>`.

**O8. Optimisation:** should I review performance on a schedule (daily/weekly), recommend changes, and
only apply after your OK? Pause rules (e.g. CPA above Rs X after Rs Y spend) automatic or
recommend-only? ★ Recommend-only at first.

**O9. Knowledge base:** you will send tutorials and long YouTube transcripts. Should I distil them
into a written playbook in this repo (`docs/ads/PLAYBOOK.md`) that I follow every time? ★ Yes.

**O10. Where ad work happens:** only in Claude sessions, or also buttons in the POS (e.g. "boost this
product" that drafts a campaign for Claude to finish)?

---

## P. Shopify migration and cutover

**P1. What to bring over** (pick all): products + images · collections · customers · past orders (for
history and lifetime value) · discount codes · pages/policies text · blog · reviews.

**P2. Old URL redirects:** keep Google rankings by redirecting `/products/...` and `/collections/...`
to the new pages. ★ Yes, automatic redirect map.

**P3. Cutover style:** ★ build and test on a staging address (e.g. `new.hoardlavish.com`), then switch
DNS on a quiet day with Shopify kept open read-only for a week. Or something else?

**P4. Can you give me Shopify admin access** (or a staff account / export files) for the data export?

**P5. Shopify apps you rely on today** that need a replacement (reviews, size chart, WhatsApp, pop-ups,
loyalty, Shopify Inbox)?

---

## Q. Legal, security and operations

**Q1. Business details for invoices/policies:** registered business name, address, BR number, VAT
number (if any), support phone/email.

**Q2. Policies:** reuse the Shopify refund/shipping/privacy text, or should I draft new ones
(you approve)? Terms of service needed?

**Q3. Admin security:** website admin actions go through the same shop-device login, plus the staff
PIN. Any admin from outside the shop (owner's phone) needs its own login. OK?

**Q4. Monitoring:** error alerts (site down, payment failures) to whom, and how (email/SMS)?

**Q5. Backups:** Supabase daily backups on your plan are enough, or do you want extra exports?

**Q6. Spam/fraud:** captcha on checkout? Block repeat fake COD numbers?

---

## R. Process and phasing

**R1. Phases.** Proposed order (each phase passes the release gate: typecheck, unit tests, sandbox,
full Playwright e2e, docs):
1. Foundations: `web` schema, web product grouping, stock reservation RPC, media storage, POS Website
   section shell
2. Storefront: catalogue, product page with video, bag, search (built from your designs)
3. Checkout and orders: payments, COD, order management in the POS, notifications, invoices
4. Reports: channel split, web dashboard, accounting (fees, ad spend), COD reconciliation
5. Analytics: first-party tracking, attribution, product engagement, Search Console
6. Meta: pixel + CAPI, catalogue feed, ads and organic insights in the POS
7. Shopify migration and cutover
8. Claude ad management playbook and workflow
Change the order? For example, should analytics go live **before** the store so ads can start on
Shopify sooner?

**R2. Ads before the new site?** Do you want to start running Meta ads on the current Shopify site
while we build? (Possible; attribution would be Meta-side only until our tracking is live.)

**R3. Testing:** the sandbox schema + Playwright gate applies to the POS today. Same gate for the
website, with test payments in PayHere sandbox mode? ★ Yes.

**R4. Plan documents:** I will write them under `docs/ecommerce/` (architecture, data model, each
phase) and `docs/ads/` (playbook, workflow). Do you want them published as shareable pages for the
client as well?
