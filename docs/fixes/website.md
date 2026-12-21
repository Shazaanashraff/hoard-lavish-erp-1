# Findings — Website

> Companion to `docs/map/website.md`. One finding per block. Newest issues at the top of their
> severity tier. When a finding is fixed, move it to the "Resolved" section with the commit sha.

Severity and category legend lives in [README.md](./README.md).

---

## Open

### WEB-01 · P0 · TEST · `supabase/migrations/025_web_store.sql`
- **Problem:** the order RPCs move stock and money. Now covered by `tests/e2e/web-orders.e2e.ts`, but that spec
  needs `WEB_E2E_SERVICE_ROLE_KEY` (sandbox) and the sandbox device login in `.env.sandbox.local`; neither is on
  the dev machine, so the spec has not RUN yet. The same cases were run as SQL on the sandbox (2026-12-20).
- **Impact:** until the spec runs, a regression in an order RPC would only be caught by hand.
- **Fix:** add the keys, run `npm run test:e2e`, then move this to Resolved.

### WEB-02 · P1 · EGRESS · `web/lib/catalog.ts`
- **Problem:** the catalogue load reads every published group, variant, media row and stock row in one go.
- **Impact:** fine at ~120 groups; grows with the catalogue. Cached (15 min + tag), so reads are per
  revalidation, not per visitor.
- **Fix:** keep the cache; if the catalogue passes ~1,000 variants, split by section/collection.

### WEB-03 · P2 · SECURITY · `web/app/api/track/route.ts`
- **Problem:** the tracking endpoint is public and unauthenticated (by design); a bot can inflate counts.
- **Impact:** skewed analytics, small DB writes. Payload capped at 64 KB / 500 events, dwell capped.
- **Fix:** add a per-IP rate limit (Vercel firewall rule or middleware) before ads go live.

### WEB-05 · P1 · SECURITY · `supabase/migrations/024_device_login_enforce.sql`
- **Problem:** 024 (API-wide shop-device check) is not applied on live. The web tables and RPCs are guarded by RLS and `device_auth.assert_shop_writer()`, but the older tables are not.
- **Impact:** the older POS tables stay readable/writable with the public key plus a device login only as far as 023/026 allow.
- **Fix:** apply 024 once every till is signed in with its shop login (undo: `ALTER ROLE authenticator RESET pgrst.db_pre_request; NOTIFY pgrst, 'reload config';`).

### WEB-06 · P2 · FEATURE · Koko / MintPay
- **Problem:** only PayHere (when configured), COD and bank transfer are offered. The order RPCs already hold stock for Koko/MintPay.
- **Fix:** add the providers' notification routes next to `/api/payhere/notify`.

### WEB-07 · P1 · FEATURE · `web/app/api/media/sign/route.ts`
- **Problem:** banner uploads were built and tested with dummy keys only. No R2 bucket, public domain or CORS rule exists yet, and no real upload has run.
- **Impact:** the Upload button answers "Uploads are not set up" (paste a link still works) until the owner does the setup in `docs/map/website.md` → Gotchas.
- **Fix:** create the bucket + public domain + CORS (`PUT`, header `Content-Type`), set the five `R2_*` variables on the store, upload one image and one video from the POS, then move this to Resolved.

### WEB-08 · P1 · LEGAL · `web/lib/catalog-core.ts` (`availabilityLabel`)
- **Problem:** the "Only N left" number is fully custom by decision (2026-12-20): it can say 3 while the shelf holds 40. Telling shoppers a false quantity is "fake urgency"; consumer-protection rules (and card/ad platforms) treat it as misleading, and a shopper who buys "the last 3" and sees the page still say 3 may complain.
- **Impact:** complaint / chargeback / policy risk on the shop's reputation; not a stock or money bug (the number never changes stock).
- **Fix (if wanted):** cap the shown number by real stock (`min(number, stock)`), or only show it while real stock ≤ a threshold. One line in `availabilityLabel`; the tests in `tests/web/catalog-core.test.ts` document the current rule.

### WEB-09 · P2 · TEST · `tests/e2e/`
- **Problem:** no Playwright spec covers the Home banner tab or the "Only N left" box through the real POS and store; they need the sandbox keys that are not on the dev machine. The carousel was driven in Chromium by hand only.
- **Fix:** add `tests/e2e/web-hero.e2e.ts` (set slides + number in the POS, read the rows back, load the store page) before the next release.

### WEB-10 · P2 · UX · `services/db/web.ts` (`setWebUrgencyLeft`)
- **Problem:** the number is saved by reading the group's `details`, changing one key and writing it back. Two admins saving different keys of the same group within the same moment could overwrite each other.
- **Impact:** very unlikely (only this key is edited from the POS today). **Fix:** move it into a small RPC using `jsonb_set` if more keys are ever edited.

### WEB-11 · P2 · SECURITY · `index.html` (POS CSP)
- **Problem:** to preview pasted banner links the POS now allows images and media from any `https:` host.
- **Impact:** only affects what the POS window can display; scripts, frames and `connect-src` are unchanged apart from `*.r2.cloudflarestorage.com`.
- **Fix:** if it matters, narrow `img-src`/`media-src` to the R2 public domain and drop "paste a link".

### WEB-12 · P2 · FEATURE · POS editors for the brand strip and testimonials
- **Problem:** the store reads `home_strip` (brand names) and `testimonials` blocks, but the POS Website section has no tab to edit them yet, so the strip always shows "Hoard Lavish" and live shows no testimonials.
- **Fix:** add two small tabs like `HeroTab.tsx`, saving through the same `web_content_blocks` path and calling `refreshStoreCache(['catalog','home'])`; the cleaning rules already exist in `web/lib/home-extras-core.ts`.

### WEB-15 · P2 · CONTENT · Google reviews are a typed copy
- **Problem:** `GOOGLE_REVIEWS` / `GOOGLE_RATING` are copied by hand from Google Maps (only 5 of 70 were visible), so they go stale, and the Maps listing currently reads "Permanently closed" (check the Business Profile). Reviewer names are public on Google but belong to real people.
- **Fix:** once the POS testimonials editor exists (WEB-12) enter the quotes there (they override the copy), or read them from the Places API with a key.

### WEB-13 · P2 · DESIGN · Home outfits use AI-generated model images
- **Problem:** the seven lookbook figures are AI-generated (one consistent model, Google Flow) and the trousers/shoes are the AI's idea of the named pant, not photographs of the real stock. They must be replaced with real shoots before launch (same file names in `web/public/models/`). The photos assume a #F4F0E9 surface behind them (a faint lighter patch near the feet can show, 1-3 levels); the shirt photos in the buy panel still show hang tags.
- **Also:** `OUTFIT_SEEDS` is a fixed list of slugs. On the live shop, outfits only appear for pairs that exist there; a POS picker for outfits is a later step.

### WEB-14 · P2 · TEST · `tests/e2e/`
- **Problem:** nothing drives the Home outfit panel (add both pieces, product-page links) or the loader through the sandbox. Checked by hand only.
- **Fix:** add `tests/e2e/web-outfits.e2e.ts` before the next release.

---

## Resolved

### WEB-04 · P2 · OPS · `fn_web_release_expired`
- Fixed 2026-12-20: migration 025 schedules `hl_web_release_expired` with pg_cron every 5 minutes (live only; verified active), and `fn_web_place_order` also releases expired holds on every order.

## WEB-15 Offer banners: POS-editable (2026-12-22)
- Done: headline = offer name, words = offer note, ticked products = chips, picture/button/show-on-Home saved per offer
  (`web_content_blocks`, placement `offer:<id>`). Stock pictures (`web/public/offers/*.webp`, AI-generated, on #F4F0E9) are used until a
  picture is uploaded.
- Open: no Playwright e2e for the new "Website banner" box in the POS offer form (needs the sandbox + a signed-in POS); the unit tests cover
  `offer-banner-core`. The banner row is written on Save of the offer, only when the box was touched; deleting an offer leaves its
  small banner row behind (harmless, it is ignored because the offer is no longer live).
- The stock pictures and the footer model are AI likenesses of the owner's model photo: confirm the model's consent, replace with real shoots.

## WEB-16 Hero video did not show (2026-12-22)
- Cause: the shop's banner clip is HEVC (2160×3840 phone `.mov`); Chrome/Edge/Firefox mostly cannot decode HEVC, and the demo only used its Drive thumbnail anyway.
  Fix: H.264 MP4 `public/preview/hero.mp4` (trimmed before the white end card) + `isLocalMediaPath` so same-site slide URLs are accepted.
- Open: the POS upload accepts any `video/mp4`, so someone can still upload HEVC. Add a check (or a hint in the Home banner tab) before the real clip is uploaded.
- Open: the loading screen still does not match the reference video (user sending it for a frame-by-frame analysis).
- The hidden page scrollbar is a deliberate choice (keyboard/wheel scrolling still works); revisit if users on desktop mice report they cannot tell how long the page is.
