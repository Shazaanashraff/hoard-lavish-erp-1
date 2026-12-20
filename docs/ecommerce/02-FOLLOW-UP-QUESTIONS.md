# Hoard Lavish Website: Follow-up Questions (round 2)

> Written 2026-12-13 after your round 1 answers ([01-DECISIONS.md](./01-DECISIONS.md)).
> Only what is still open, unclear, or where I found a problem with an answer.
> Reply the same way: `F-2: a`, `F-8: ★`. ★ = my recommendation.

---

## Part 1: Problems I found with round 1 answers (please read these first)

### F-1. The 3-day launch
You want the new site live in 3 days, with **every page done at launch** (E1). Those two don't fit
together. Launch also depends on things neither of us controls: your designs, the payment gateways
issuing new credentials (F-9), DNS for the domain and email (F-6), and real product photos.
The site, checkout, order handling in the POS, OTP login, gift cards in the till, stock reservation
and testing are a lot of work for 3 days, even moving fast.

Shopify renews in about 20 days, so there is room. Which do you want?
a) ★ Full scope, launch **before the Shopify renewal date** (about 20 days). I plan the phases
   backwards from that date.
b) Pay one more Shopify month as a safety net, launch when it's ready and tested
c) Something live in 3 days with a smaller scope (tell me what can wait). This contradicts E1.

### F-2. Vercel's free plan doesn't allow commercial sites
Vercel's free (Hobby) plan is for personal, non-commercial use. A shop that sells products breaks
those terms, and they can suspend the project. Options:
a) ★ **Cloudflare** (Workers/Pages): free plan allows commercial use, runs Next.js, and pairs with
   free Cloudflare DNS and free R2 storage for videos and images (F-3). Same Git-push deploys.
b) Vercel Pro, about $20/month (breaks the $0 budget)
c) Netlify free
The same question applies to hosting the POS PWA (F-20).

### F-3. Video and image hosting: Cloudinary vs Cloudflare R2
Cloudinary's free plan gives 25 credits a month **shared** between storage, bandwidth and
transformations. With around 100 ad visitors a day each loading a few short videos plus images, I
expect bandwidth alone to get near or over that within a month, after which media stops loading.
a) ★ **Cloudflare R2**: 10 GB storage free and **no bandwidth charges at all**, served from
   Cloudflare's global network. I compress every video when it is uploaded in the POS (short loop,
   720p, roughly 1 MB, plus a still poster frame), so it starts almost instantly on mobile data, and
   images in a few sizes.
b) Cloudinary free (easier transformations, but the credit cap is a risk)
c) Both: Cloudinary only to transform, R2 to store and serve
Either way, never Supabase Storage: its free egress allowance is small and the POS already uses it.

### F-4. Automatic WhatsApp messages are not free
You chose email + WhatsApp for "back in stock" (E13). Sending WhatsApp messages automatically needs
the WhatsApp Business Platform, which Meta charges for per message (small, but not $0). Options:
a) ★ **Email automatically** (free), plus a **"Notify on WhatsApp" list in the POS**: when stock comes
   back, staff tap each name and WhatsApp opens with a ready-written message. Free, a few seconds per
   customer.
b) Fully automatic WhatsApp (needs a WhatsApp Business Platform setup and a small per-message cost)
c) Email only

### F-5. The loyalty pop-up needs an OTP
If typing a phone number shows the points and offers for that number, anyone can type someone
else's number and see their name and balance. Proposal: phone number → **SMS code** → then show
points and offers, and remember the browser (F6) so it is asked once. Each code is one text.lk SMS.
OK? ★ Yes.

### F-9. Payment gateways don't move from Shopify by themselves
The merchant accounts stay yours, but a custom site needs its **own API credentials** and the new
domain approved by each provider:
- **PayHere:** you add the domain in the PayHere merchant portal to get a merchant secret. Usually
  quick and self-service.
- **Koko and MintPay:** you usually have to contact them and ask for a direct (non-Shopify)
  integration and credentials. This can take days and can block launch.
Can you contact Koko and MintPay **now** and ask for "custom website / API integration credentials
and sandbox access" for hoardlavish.com? Which other methods are on the Shopify checkout today
(bank transfer, COD, card on delivery, others)?

### F-10. Re-colouring the model video in code: honest expectations
What is realistic without generative AI services:
- **Same garment, different colour:** possible for free. An open-source model finds the garment in
  each frame and I recolour it. Good for mid-tones (navy → olive), weaker for big jumps
  (black ↔ white), where fabric texture and shadows look wrong.
- **A different garment** (shirt → pants, or another style): not realistic in code. That needs
  generative video or a real shoot.
Send me 1–2 clips and I'll make a test on one product before we decide. OK? ★ Yes.

---

## Part 2: Blocks the architecture

### F-7. Branch name
You said the open branch is "Atalcote". The POS has **Ethul Kotte** and **Mount Lavinia**. Is
Ethul Kotte the one? Its address and phone will appear on the pick-up option and invoices.

### F-8. Grouping POS variants into one product page
In the POS each colour/size is its own product ("NT Relax Pant — Black / 32"). On the website a
shopper should see **one** "NT Relax Pant" page with colour and size pickers. How should the site know
which POS products belong together?
a) ★ **Automatic, with a manual override**: the variation builder already names them
   `<base> — <colour> / <size>`, so I group by base name and read colour/size from the product's
   colour and size fields. In the Website section you see each group and can fix it, rename it,
   or tick which variants are on the web.
b) Fully manual: in the Website section you create a web product and pick its POS variants
c) Each POS product is its own web page (no pickers)
And: is the **video + 4 images per colour** (each colour of a style gets its own) or **per style**
(one video for all colours)?

### F-11. The free analytics stack
GA4 is decided. To get "as much as possible" at $0 I suggest adding these free tools:

| Tool | What it gives | Cost |
|------|---------------|------|
| GA4 | Traffic, sources, campaigns, funnels, pages | Free |
| Microsoft Clarity | Heatmaps (where people tap and scroll), session recordings, rage clicks | Free, no limits |
| Google Search Console | The search words that brought people, including "hoard lavish" | Free |
| Meta Pixel + Conversions API | Lets Meta see purchases and optimise ads | Free |
| Our own tracking | Source, campaign and ad saved on **every order**, plus small daily totals per product (views, time on page, video watched, colour clicked, add-to-bag) kept in Supabase | Free, a few MB a month |
| PostHog (optional) | Product funnels and paths; free up to 1M events a month | Free tier |

The POS **Analytics** tab then reads GA4, Search Console and Meta through their APIs and combines
them with our own order data. OK with this stack? Include PostHog? ★ Yes to all except PostHog, which
we add only if GA4 + Clarity fall short.

Also: please open **Supabase dashboard → Usage** and tell me this month's **Database size** and
**Egress**. An old doc says the POS alone was using more than 1 GB a day of egress, and the free plan
allows only a few GB a month. If that's still true, the website can't share the project without
fixing it first.

### F-12. Offer + coupon stacking warning
Who sees the "you are stacking an offer with a coupon, allow?" question?
a) ★ The **admin**, once, when creating the coupon ("Allow with offers: yes/no")
b) The **shopper**, at checkout
c) Both

### F-13. Gift cards
- Digital only (a code by email/SMS), or also physical cards sold in the shop?
- Fixed amounts (e.g. Rs 2,500 / 5,000 / 10,000) or any amount?
- Can a balance be used across several purchases? Expiry?
- Redeeming in the shop means a new **"Gift card" payment method at the POS till**. OK? ★ Yes.

### F-14. Loyalty points
- What does the POS give today (e.g. 1 point per Rs 100)? I'll read the code, but confirm it's
  what the business wants.
- Can points be **spent** online (as a discount), or only earned? Can they be spent in the shop today?

---

## Part 3: Needed before launch (facts only you have)

**F-6. Domain and email.** Who manages the hoardlavish.com DNS, and can you log in? Is there a
business email (orders@hoardlavish.com)? Sending invoices by email needs DNS records added to the
domain; I suggest a free email service (Resend: 3,000 emails a month free).

**F-15. Delivery.** Which courier do you use? What are the current shipping fees (flat, Colombo vs
outstation, free above Rs X)? Delivery time to promise on the site?

**F-16. Still waiting from round 1:** COD rules (G3), bank transfer with slip upload (G4),
confirm-by-phone step before dispatch (G5).

**F-17. Pick-up orders.** Pay online and collect, pay at the counter on collection, or both? How long is
an unpaid pick-up order held before the stock is released?

**F-18. Reviews.** Verified buyer = phone verified **and** has a delivered order containing that
product? ★ Yes.

**F-19. Shopify data.** Can you give me a Shopify staff account, or export products, customers and
orders as CSV from Shopify admin? Needed to import customers (F7), images (B8) and old URLs.

**F-21. WhatsApp number** for the footer, and the newsletter: where should sign-ups go (a list in the
POS, or a tool like Mailchimp/Brevo free)? ★ A list in the POS.

**F-22. Website admin on a phone.** The POS has a mobile web version (F-20). Should the Website section
(orders, products, analytics) work there too, so the owner can handle orders from a phone? ★ Yes.

---

## Part 4: The POS PWA you asked about

**What's done** (merged into `main`): every POS screen works on a phone (responsive layouts, a
drawer menu, mobile POS checkout flow, camera barcode scanner, Android back button closes popups), plus
installable-app setup (manifest, icons, service worker, offline login cache) built with
`npm run build:web`.

**What's not done:**
1. **It isn't hosted anywhere** as far as the repo shows: the hosting step is still open in
   `docs/mobile-pwa-plan.md`. Same commercial-use question as F-2.
2. **Each phone now needs its own device login.** Since v1.5.2 the database only talks to
   registered shop devices, so every phone or tablet needs a device account created and registered
   (`docs/security/device-login.md`), then signs in once.
3. **Not tested on a real phone since device login shipped.**
4. **Data usage** (the egress work in F-11) was deferred by the client. It matters more on mobile
   data.

**F-20. Questions:**
- By "Johnny's PWA" do you mean your **Johnnyz POS** project? That code isn't in this repo. What about
  it should this one match: install button, offline selling, look and feel, hosting, something else?
- Is the web build deployed anywhere today (a URL)?
- How many phones/tablets will the client use? (One device account each.)
- Should finishing and delivering the PWA run **in parallel** as its own separate task, while this
  session keeps planning the website? ★ Yes.

---

## Part 5: Later, for the ads phase (no rush)

- **N1** Meta Business Manager, Ad Account, Facebook Page and Instagram Business account: who owns
  them, who is admin?
- **N2** Is a Meta Pixel on the Shopify site now? Its ID?
- **O1** Which Meta MCP you will connect.
- **O3** Monthly ad budget and max daily budget per campaign.
- **O4** Default audience: Sri Lanka only or delivery districts only, age range, gender.
- **N4** TikTok as well, or Meta only?
