# Hoard Lavish owner view (companion PWA)

A read-only phone app for the owner: today's sales, every bill and exchange, reports, and stock,
per branch or for all branches. Live at **https://hoard-lavish-erp.vercel.app**.

It is plain HTML, CSS and JavaScript with no build step. The layout and components come from the
Johnnyz companion (`Shazaanashraff/johnnyz-pos` → `prototypes/companion-pwa`); the colours and type
are Hoard Lavish's (`css/tokens.css`, `css/brand.css`).

## Pages

| Page | What it shows |
| --- | --- |
| Today | Net sales so far against the same weekday last week, sales by hour, bills, average bill, pieces sold, gross profit, how customers paid, discounts and offers, top sellers, stock summary, sales by branch, recent bills |
| Sales | Bills and exchanges for any day (calendar picker, search, filters), each bill in detail, CSV / PDF |
| Reports | Day, 7 days, 30 days or any dates: summary (gross → net → profit → after expenses), payments, expenses, categories, best sellers, items sold, busiest times, CSV / PDF |
| Stock | Pieces and value per branch, running low, sold out, sold in 30 days; each product with its sizes and colours per branch; CSV / PDF |
| Settings | Sign-in, sync state, branches |

The figures follow the POS dashboard (`docs/map/dashboard.md`): net sales = sale totals + exchange
differences; profit = net sales − cost of goods. Days are the phone's local days (Sri Lanka).

## Motion

`css/motion.css` + `js/motion.js` add the small movements: pages fade and slide in, cards and rows rise in
one after another, figures count up, bars grow, buttons press down, and the bottom bar slides to the page
you picked. Nothing blocks reading: when the phone is set to "reduce motion" everything is shown straight
away, and figures are always the real figures (the count-up ends on the exact value).

## Read-only

- The app only sends GET requests (`js/auth.js` has no write helper).
- Its login is a Supabase Auth user registered as a read-only device (migration 026). The database
  refuses that login's writes; see `docs/security/device-login.md` → "Owner view (read-only) logins".
- `config.js` holds the project URL and the public (anon) key, the same ones the POS ships with.
  Never put a service-role key here.

## Data and egress

`js/data.js` reads `sales` (with `sale_items`), `exchanges` (with `exchange_items`), `expenses`,
`products`, `product_branch_stock`, `branches` and `app_settings`.

- A full read (last 120 days of sales, exchanges and expenses, plus products and stock) when the app
  opens and every 6 hours.
- Every 2 minutes while on screen, and when the app comes back to the foreground: a partial read of
  yesterday and today only.
- Stock again when the Stock page opens, at most every 5 minutes.
- The last read is kept in IndexedDB for offline use and wiped on sign-out. Money is integer cents.

## Run it locally

```powershell
node companion/serve.mjs 4180
```

Then open http://localhost:4180 (the `companion` entry in `.claude/launch.json` does the same).

## Deploy

See `docs/mobile-pwa-plan.md` §2.10. Bump `VERSION` in `sw.js` on every deploy so phones pick up
the new files.
