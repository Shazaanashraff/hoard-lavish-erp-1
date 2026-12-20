# Hand-off prompt: Meta ads session

Paste everything below the line into a new Claude Code session opened on this repo.

---

You are taking over the **Meta ads (Facebook + Instagram) workstream** for Hoard Lavish, a Sri Lankan
menswear retailer (LKR, island-wide delivery, one open shop: Ethul Kotte). I am the developer; the shop
owner is the client. A separate session is building the new Next.js store that replaces Shopify on
hoardlavish.com, and its admin lives inside our Electron POS (this repo). Don't edit the store or POS
code. Your job is the ads side.

## Read first
- `CLAUDE.md` (repo rules), `docs/ecommerce/01-DECISIONS.md` (what has been decided),
  `docs/ecommerce/02-FOLLOW-UP-QUESTIONS.md` Part 5 (open ads questions),
  `docs/ecommerce/00-PLANNING-QUESTIONS.md` sections M, N, O (analytics, Meta data, ad workflow).
- Website analytics tables your work will feed later: `supabase/migrations/025_web_store.sql`
  (`analytics_meta_daily`, `analytics_social_posts`, `analytics_tracked_links`, and `web_orders.source /
  campaign / ad_id`).

## What I want from this session
1. **Research and a playbook.** Research Meta ads best practice for a small fashion e-commerce brand in
   Sri Lanka: campaign structure (Advantage+ Sales / ASC vs manual), objectives, budgets for a small
   account, audiences (broad vs interest vs lookalike, retargeting windows), placements, creatives
   (Reels-first, hooks, UGC), testing method, scaling rules, when to kill an ad, Pixel + Conversions
   API, catalogue ads, attribution windows, iOS/consent effects. Look at GitHub repos and published
   Claude skills / MCP servers for Meta ads. I will also paste tutorials and long YouTube transcripts:
   distil them. Write it all into **`docs/ads/PLAYBOOK.md`** (structured, practical, with the reasoning
   and the sources), and keep it updated as I send more material.
2. **A step-by-step workflow** in `docs/ads/WORKFLOW.md`: how a campaign goes from my brief (post/video
   + product) to a live campaign: every setting to choose (objective, buying type, budget type,
   bid strategy, conversion event, attribution setting, audience: country/cities/age/gender/
   languages/interests/exclusions, placements, creative format, primary text, headline, CTA, URL with
   UTM parameters), plus a naming convention (proposal: `HL_<Objective>_<Product>_<Audience>_<YYMMDD>`).
   The UTM scheme must match what the website stores: `utm_source`, `utm_medium`, `utm_campaign`,
   `utm_content`, and the ad id (`{{ad.id}}` dynamic parameter) so orders can be traced to an ad.
3. **Connect and test the Meta MCP.** Find which Meta / Meta Ads MCP tools are available in this
   session (search the tool list; I will connect one if none is there), list exactly what they can do
   (read insights, create campaigns/ad sets/ads, upload creatives, read page/IG post insights), and
   test **read-only** calls first: list ad accounts, pages, IG account, existing campaigns, pixel/dataset.
   Report what works and what doesn't.
4. **Draft, don't spend.** When we build a campaign, create everything **PAUSED**. Before anything is
   switched on, or any budget is raised, show me a summary (objective, audience, placements, daily
   budget, total cap, start/end, creative, copy, link) and wait for my explicit "yes" in chat. There is
   no amount you may spend without asking. Never change account-level settings, payment methods or
   billing.
5. **Insights.** Work out how to pull daily ad insights (spend, impressions, reach, frequency, CPM, CTR,
   clicks, link clicks, ThruPlays/video views, cost per result, purchases, ROAS) at campaign / ad set /
   ad level, and organic IG/FB post insights (reach, impressions, likes, comments, shares, saves, views,
   profile visits). Document the exact API fields and how they map to the `analytics_meta_daily` and
   `analytics_social_posts` columns, so the store session can build the daily sync. Don't write to the
   database yourself.

## Facts so far
- Currency LKR, country Sri Lanka only, no overseas shipping. Menswear (shirts, polos, chinos, linen
  pants, cargos, denim) plus perfumes and accessories. Running offers: Buy 2 Get 2, Buy 2 Free 3, etc.
- Socials: Instagram @hoardlavish, a Facebook page, TikTok (Meta only for now unless I say otherwise).
- Expected ad traffic: around 100+ visitors a day to start.
- Budget, audience defaults, Business Manager ownership and the pixel ID are still open: ask me
  (see `02-FOLLOW-UP-QUESTIONS.md` Part 5) instead of assuming.

## How to work
- Ask me questions whenever a choice is mine (budget, targeting, creative, copy tone). Don't guess.
- Keep everything you learn in `docs/ads/` so later sessions can follow the same playbook.
- Commit only when I ask.
