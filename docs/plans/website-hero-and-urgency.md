# Plan — editable home banner + "only N left" (website)

> Two admin controls in POS → Website. No database migration: both use tables from 025.
> Read first: `docs/map/website.md`, `docs/fixes/website.md`.

## 1. Home banner (hero) editable from the POS

**What the admin can do** (POS → Website → **Home banner** tab): set the headline, the line under it, the
button label and link; add up to 6 slides, each an **image or a video** (with an optional still image for a
video); reorder / remove slides; set the seconds each image shows. One slide = a plain banner, two or more =
a carousel. Files are uploaded from the POS to Cloudflare R2; pasting an already-hosted `https://` link also works.

**Where it is stored:** `web_content_blocks`, `placement = 'home_hero'` (one row, already read by
`web/lib/home-content.ts`). `data` =
`{ title, body, ctaLabel, ctaHref, intervalSec, slides: [{ kind: 'IMAGE'|'VIDEO', url, posterUrl?, alt? }] }`.
The old single `videoUrl` / `posterUrl` keys still work when `slides` is missing.

**Store:** the hero becomes a client carousel (cross-fade, dots, pause when the tab is hidden, honours
reduced-motion). A video slide plays muted; with several slides it moves on when the video ends, with one
slide it loops.

**Upload path:** POS → `POST <site_url>/api/media/sign` (guarded by the shared `revalidate_secret`) → the store
returns a 5-minute presigned R2 `PUT` URL + the public URL → the POS `PUT`s the file straight to R2 → the
public URL is saved in the slide. R2 keys never leave the store server. Images are shrunk in the POS first
(longest side 2400 px, WebP) to keep the bucket and the page light. No Supabase Storage (egress).

| Rule | Value |
|------|-------|
| Slides | 1–6 (none = the built-in default hero) |
| Image upload | JPEG / PNG / WebP / AVIF, ≤ 8 MB after shrinking |
| Video upload | MP4 / WebM, ≤ 40 MB (keep it a short silent loop) |
| Seconds per image | 3–20, default 6 |
| Link | `https://` only |

Setup needed once (owner): an R2 bucket with a public domain, a CORS rule allowing `PUT` from the POS, and
the five `R2_*` variables on the store (`web/.env.example`). Until then the Upload button explains what is
missing and paste-a-link still works.

## 2. "Only N left" under a product

Per website product (group) the admin types a number 1–99, or clears it. Stored in
`web_product_groups.details.urgencyLeft` (no new column).

**Rule (the custom number is shown as typed):**

| Real stock (shop branch) | Admin number | Store shows |
|--------------------------|--------------|-------------|
| 20 | 3 | Only 3 left |
| 20 | none, threshold 5 | nothing |
| 4 | none, threshold 5 | Only 4 left (existing rule) |
| 2 | 7 | Only 7 left (as typed) |
| 0 | 3 | Sold out (nothing to buy, so the number is never shown) |
| 20 | 0 / blank / 120 / 2.5 / "abc" | treated as none |

Shown on the product page under the price and on the product card tag. On the product page the number is
hidden for a size/colour that is itself out of stock.

## 3. Out of scope
Scheduling a hero by date, per-colour numbers, countdown timers, auto-decrementing the shown number.

## 4. Tests
Pure rules in `web/lib/hero-core.ts`, `web/lib/media-core.ts`, `web/lib/catalog-core.ts` →
`tests/web/hero-core.test.ts`, `media-core.test.ts`, `catalog-core.test.ts`. The e2e gate for a release still
applies (`npm run test:e2e`, needs the sandbox keys, not available where this was built).
