# Hoard Lavish Website: Decision Log

> Source of truth for what has been decided. The plan documents are written from this file.
> Round 1 answers: 2026-12-13. Question IDs refer to [00-PLANNING-QUESTIONS.md](./00-PLANNING-QUESTIONS.md).
> Open and unclear items: [02-FOLLOW-UP-QUESTIONS.md](./02-FOLLOW-UP-QUESTIONS.md).
>
> Legend: **Decided** = you said it. **Default** = you said "use default", so my ★ recommendation
> applies. **Flagged** = decided, but I found a problem; see the follow-up file.

## A. Project setup

| ID | Decision | Type |
|----|----------|------|
| A1 | Website lives in a separate folder in this repo (`web/`) | Decided |
| A2 | Hosting on Vercel, $0 | **Flagged (F-2)**: Vercel's free plan is non-commercial only |
| A3 | Existing Supabase project; separate `web` schema and `analytics` schema; POS tables untouched except stock | Decided |
| A4 | Supabase **Free** plan. Analytics must be as rich as possible but stay inside free limits | Decided |
| A5 | Domain hoardlavish.com; DNS probably managed by Shopify, to be confirmed | Open (F-6) |
| A6 | Shopify renews in about 20 days; you want the new site live in 3 days | **Flagged (F-1)** |
| A7 | Running-cost budget $0: free tiers only | Decided |
| A8 | You are the only developer; no designer or other staff on the build | Decided |
| A9 | You are the developer; the Hoard Lavish owner is the client | Decided |

## B. Catalogue

| ID | Decision | Type |
|----|----------|------|
| B1 | Web products **are** POS products: same cost, details and stock. A new product is always created in POS Inventory first, then put on the web | Decided; grouping of variants into one page still open (F-8) |
| B2 | Every POS product gets an **"On website"** checkbox; the POS admin decides what is published | Decided |
| B3 | Out-of-stock variants shown greyed out, with a **wishlist / notify-me by email** (WhatsApp too, see E13) | Decided |
| B4 | Website content fields follow the product-card design, decided when designs are done | Decided (later) |
| B5 | Website price defaults to the POS price but is **editable per product** for the web. Admin can add **checkout additions** (e.g. card surcharge %, PayHere fee, tax). **None are pre-set**; admin adds them in the panel | Decided |
| B6 | Recreate the Shopify collections as **website collections**, created in the POS Website section, products **hand-picked** | Decided |
| B7 | Non-clothing gets its own sections: **gift cards, bundles, accessories** (perfumes) | Decided |
| B8 | Placeholders for now, or download the Shopify images; you will supply real photos | Decided |
| B9 | A **universal size chart** shown on every product, plus a **find-my-size helper** (height + weight) | Decided |
| B10 | SKUs/barcodes never shown to shoppers | Decided |
| B11 | Gift cards can be **bought on the website and redeemed in store** (and online) | Decided |

## C. Stock and fulfilment

| ID | Decision | Type |
|----|----------|------|
| C1 | Website sells the **same POS inventory**; online orders are fulfilled from the **Ethul Kotte** branch (Mount Lavinia is closed) | Decided; branch name to confirm (F-7) |
| C2 | Only Ethul Kotte packs and ships | Decided |
| C3 | Stock is **reserved the moment an order is placed**; the POS cannot sell a reserved unit | Decided |
| C4 | Abandoned online payment: hold 30 minutes, then release | Decided |
| C5 | **Pick-up in store**, Ethul Kotte only | Decided |
| C6 | The database decides the last unit atomically | Decided |
| C7 | POS shows "reserved for web orders" quantities | Decided |
| C8 | Show "Only N left" when stock is 5 or fewer (threshold editable in settings) | Decided |

## D. Pricing and offers

| ID | Decision | Type |
|----|----------|------|
| D1 | Same offers engine runs on POS and web. Offers show on the site as an **Offers / Bundles** section | Decided |
| D2 | Coupon codes created in the admin dashboard | Decided |
| D3 | Automatic discounts (free shipping over X, etc.) are admin settings; none pre-set | Decided |
| D4 | Influencer / affiliate codes managed in the admin | Decided |
| D5 | No VAT for now | Decided |
| D6 | Coupon + offer stacking: the admin gets a warning ("this stacks with an offer, allow?") and chooses yes/no | Decided; who sees the warning to confirm (F-12) |

## E. Storefront

| ID | Decision | Type |
|----|----------|------|
| E1 | **Every page needed is live at launch**; nothing deferred to a phase 2 | Decided |
| E2 | Branded **paper bag** that items visibly drop into, opening a side panel. Several design previews before choosing | Decided |
| E3 | Each product: **1 video + 4 images**. Images show while the video loads; video must load fast. About 5 colours per product, some products single-variant | Decided |
| E3b | Try **re-colouring one model video in code** for other colours (no Higgsfield or similar). If it looks bad, you supply real videos/images per product | Decided; see F-10 |
| E3d | Video hosting: Cloudinary, or a better free option if there is one | Open: I recommend Cloudflare R2 (F-3) |
| E4 | Logo and brand assets taken from the current site; designs coming from you | Decided |
| E5 | Simple search | Decided |
| E6 | Collection filters: my choice (size, colour, price, in-stock) | Decided |
| E7 | Reviews only from **verified buyers**, verified by a linked phone number | Decided |
| E7b | **Loyalty pop-up** after 10–15 s of scrolling: "Shopped with us before?" → phone number → shows loyalty points and offers | Decided; **Flagged (F-5)**: needs an OTP |
| E8–E10 | English only · LKR only · no overseas shipping | Decided |
| E11 | WhatsApp chat link in the **footer only** (number to come) | Decided |
| E12 | Newsletter sign-up in the **footer only** | Decided |
| E13 | Back-in-stock notify by **email and WhatsApp**, no SMS | Decided; **Flagged (F-4)**: automatic WhatsApp costs money |
| E14 | "You may also like" and recently viewed | Decided |
| E15 | Mobile-first, but the desktop must be polished (the client reviews on desktop) | Decided |
| E16 | No installable app for the website | Decided |

## F. Customers

| ID | Decision | Type |
|----|----------|------|
| F1 | No account needed; guest checkout. Prompt: "add your phone number to earn N loyalty points" | Decided |
| F2 | Sign-in = **phone number + SMS OTP** (text.lk), short clear SMS text | Decided |
| F3 | Web and POS customers are linked (by phone) | Decided |
| F4 | Same loyalty rate as the shop | Decided |
| F5 | Web customers included in SMS campaigns | Decided |
| F6 | Order history saved to the account and **remembered in the browser**: same browser = recognised; new device / incognito = not | Decided |
| F7 | Import Shopify customers (phones) | Decided |

## G. Checkout and payments

| ID | Decision | Type |
|----|----------|------|
| G1 | Same methods as the Shopify site (PayHere, Koko, MintPay, ...) | Decided |
| G2 | Reuse the merchant accounts already set up for Shopify | **Flagged (F-9)**: new API credentials needed |
| G3–G5 | COD rules, bank transfer, order confirmation call | Waiting on you |
| G6 | Invoice = **emailed PDF**, plus an **A4 printed receipt** in the parcel. Separate `WEB-` invoice series | Decided / Default |
| G7 | Default checkout fields for now | Decided |
| G8 | No abandoned-checkout messages for now | Decided |

## H–R. Everything else

You said "use default for the rest". My ★ recommendations in sections H to R apply, **except** where
a fact only you have is needed (courier, shipping fees, accounts, budgets). Those are in the
follow-up file. In short, the defaults mean:

- **Delivery (H):** manual tracking numbers first, courier API later; a tracking page with no login.
- **Orders (I):** the proposed status list; barcode scan when packing; a delivered web order becomes a
  normal POS sale with `channel = 'WEB'` via the atomic sale RPC; notes and an activity timeline.
- **POS admin (J):** a "Website" sidebar link with tabs (Orders, Products, Collections, Customers,
  Discounts, Analytics, Ads, Content, Settings); proposed role split; banners edited from the POS.
- **Reports (K):** channel filter on the dashboard plus a Website tab; COD counted at delivery, prepaid
  at payment; Meta spend imported as an expense; COD reconciliation; profit per order; web section in
  the Day End PDF.
- **Analytics (M):** GA4 (your choice) plus other free tools (see F-11); attribution saved on every
  order; daily roll-ups only in Supabase; consent banner; live visitors counter.
- **Meta (N/O):** keep the existing pixel; organic and ads insights synced daily; catalogue feed;
  Claude builds campaigns as paused drafts and never spends without your OK in chat.
- **Migration (P):** products, images, collections, customers, past orders; old URLs redirected;
  staging address first, then DNS switch.
- **Process (R):** the sandbox + Playwright release gate applies to the website too.
