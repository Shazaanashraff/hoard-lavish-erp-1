-- 025: Website store + analytics groundwork. See docs/ecommerce/03-ARCHITECTURE.md.
--
-- Everything the website owns lives in its own tables, prefixed web_ (store) and
-- analytics_ (traffic roll-ups), so the POS tables stay untouched except for:
--   * products / product_branch_stock: the website sells the same rows and stock
--   * sales: + channel ('POS' | 'WEB') and web_order_id, so every report counts web sales
--   * offers: + channels, so an offer can run in the shop, on the web, or both
--   * payment_method enum: + COD, Koko, Gift Card
--
-- Why prefixed tables and not a separate schema: the sandbox (docs/SANDBOX.md) is
-- generated from these files re-pointed at `sandbox`, and the device-login checks
-- (023/024) are per schema. Prefixed tables get both for free.
--
-- Who can touch what:
--   * The website's Next.js server uses the service_role key (server only, never in a
--     browser). service_role bypasses RLS and the device pre-request check.
--   * POS devices (signed-in shop devices) manage everything from the Website section.
--   * anon gets nothing.
--
-- Safe to re-run: every statement is IF NOT EXISTS / OR REPLACE / guarded.

-- ============================================================
-- 0. POS-side additions
-- ============================================================
-- Read-only owner-view logins (026) must not change anything here either. Same column and
-- function as 024/026, repeated so the three files can run in any order.
ALTER TABLE device_auth.shop_devices
  ADD COLUMN IF NOT EXISTS read_only BOOLEAN NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION device_auth.is_read_only_device()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM device_auth.shop_devices d
    WHERE d.user_id = auth.uid() AND d.revoked_at IS NULL AND d.read_only
  );
$$;
REVOKE ALL ON FUNCTION device_auth.is_read_only_device() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION device_auth.is_read_only_device() TO anon, authenticated, service_role;

-- Guard for the SECURITY DEFINER functions below that shop devices call over the API: refuse a login that
-- isn't a registered shop device and a read-only owner view. Server-side callers (service_role, cron) carry no
-- user, so they pass. Until migration 024 turns on the API-wide check, this is what protects these writes.
CREATE OR REPLACE FUNCTION device_auth.assert_shop_writer()
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  IF NOT device_auth.is_shop_device() THEN
    RAISE EXCEPTION 'This login is not a registered shop device.' USING ERRCODE = '42501';
  END IF;
  IF device_auth.is_read_only_device() THEN
    RAISE EXCEPTION 'This login can only view the shop.' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION device_auth.assert_shop_writer() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION device_auth.assert_shop_writer() TO anon, authenticated, service_role;

ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'COD';
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'Koko';
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'Gift Card';

ALTER TABLE sales ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'POS';
ALTER TABLE sales ADD COLUMN IF NOT EXISTS web_order_id UUID;
DO $$ BEGIN
  ALTER TABLE sales ADD CONSTRAINT sales_channel_check CHECK (channel IN ('POS', 'WEB'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_sales_channel_date ON sales (channel, date);

-- Offers: where they run. Existing offers keep running in the shop AND show on the web.
ALTER TABLE offers ADD COLUMN IF NOT EXISTS channels TEXT[] NOT NULL DEFAULT ARRAY['POS', 'WEB'];

-- Customers: phone verified by an SMS code on the website.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers (phone);

-- ============================================================
-- 1. Settings (one row)
-- ============================================================
CREATE TABLE IF NOT EXISTS web_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  fulfilment_branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  pickup_enabled BOOLEAN NOT NULL DEFAULT true,
  pickup_branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  low_stock_threshold INT NOT NULL DEFAULT 5,
  reservation_minutes INT NOT NULL DEFAULT 30,
  loyalty_points_per_rupees INT NOT NULL DEFAULT 10,   -- mirrors fn_complete_sale: 1 point per Rs 10
  whatsapp_number TEXT NOT NULL DEFAULT '',
  support_email TEXT NOT NULL DEFAULT '',
  support_phone TEXT NOT NULL DEFAULT '',
  universal_size_chart JSONB NOT NULL DEFAULT '[]'::jsonb,
  size_helper JSONB NOT NULL DEFAULT '{}'::jsonb,       -- height/weight → size rules for "find my size"
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE web_settings ADD COLUMN IF NOT EXISTS site_url TEXT NOT NULL DEFAULT '';             -- https://hoardlavish.com, for the POS to refresh the store cache
ALTER TABLE web_settings ADD COLUMN IF NOT EXISTS revalidate_secret TEXT NOT NULL DEFAULT '';    -- same value as the store's REVALIDATE_SECRET
ALTER TABLE web_settings ADD COLUMN IF NOT EXISTS bank_instructions TEXT NOT NULL DEFAULT '';    -- shown after a bank-transfer order
INSERT INTO web_settings (id, fulfilment_branch_id, pickup_branch_id)
SELECT 1, b.id, b.id FROM branches b WHERE b.name ILIKE 'Ethul Kotte%' LIMIT 1
ON CONFLICT (id) DO NOTHING;
INSERT INTO web_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ============================================================
-- 2. Catalogue: web products group POS products by name
-- ============================================================
-- One web product (a "style", e.g. NT RELAX PANT) groups many POS products
-- (each colour/size row). group_key is the normalised base name; see fn_web_group_key.
CREATE TABLE IF NOT EXISTS web_product_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_key TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'CLOTHING'
    CHECK (section IN ('CLOTHING', 'ACCESSORIES', 'BUNDLES', 'GIFT_CARDS')),
  description TEXT NOT NULL DEFAULT '',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,          -- card/page content fields, shaped by the design
  web_price NUMERIC(12,2),                              -- NULL = POS price
  compare_at_price NUMERIC(12,2),
  is_published BOOLEAN NOT NULL DEFAULT false,
  sort INT NOT NULL DEFAULT 0,
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The "On website" tick on a POS product = a row here with is_published.
CREATE TABLE IF NOT EXISTS web_product_variants (
  product_id UUID PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES web_product_groups(id) ON DELETE CASCADE,
  is_published BOOLEAN NOT NULL DEFAULT true,
  web_price NUMERIC(12,2),                              -- NULL = group web_price, else POS price
  sort INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_web_variants_group ON web_product_variants (group_id);

-- Media: 1 video + 4 images per colour (color NULL = whole style). Files live on
-- external storage (never Supabase Storage: egress); this table holds URLs only.
CREATE TABLE IF NOT EXISTS web_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES web_product_groups(id) ON DELETE CASCADE,
  color TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('VIDEO', 'IMAGE')),
  url TEXT NOT NULL,
  poster_url TEXT,
  width INT,
  height INT,
  bytes INT,
  alt TEXT NOT NULL DEFAULT '',
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_web_media_group ON web_media (group_id, color, position);

CREATE TABLE IF NOT EXISTS web_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT false,
  show_in_menu BOOLEAN NOT NULL DEFAULT true,
  sort INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS web_collection_items (
  collection_id UUID NOT NULL REFERENCES web_collections(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES web_product_groups(id) ON DELETE CASCADE,
  position INT NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, group_id)
);

-- Homepage banners and other editable blocks (scheduled).
CREATE TABLE IF NOT EXISTS web_content_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  placement TEXT NOT NULL,                              -- e.g. 'home_hero', 'home_strip', 'announcement'
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 3. Customers on the website (phone + SMS code; POS customers table is the person)
-- ============================================================
CREATE TABLE IF NOT EXISTS web_otp_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL,                                  -- normalised 94XXXXXXXXX
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'SIGN_IN',
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_web_otp_phone ON web_otp_codes (phone, created_at DESC);

-- "Remember this browser": a long-lived session per device, token stored hashed.
CREATE TABLE IF NOT EXISTS web_customer_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS web_customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  line1 TEXT NOT NULL DEFAULT '',
  line2 TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  landmark TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS web_back_in_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  group_id UUID REFERENCES web_product_groups(id) ON DELETE SET NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'EMAIL' CHECK (channel IN ('EMAIL', 'WHATSAPP')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notified_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_web_bis_product ON web_back_in_stock (product_id) WHERE notified_at IS NULL;

CREATE TABLE IF NOT EXISTS web_newsletter (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  unsubscribed_at TIMESTAMPTZ
);

-- ============================================================
-- 4. Discounts
-- ============================================================
CREATE TABLE IF NOT EXISTS web_affiliates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  commission_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Coupons and automatic discounts (is_automatic = applied without a code).
CREATE TABLE IF NOT EXISTS web_coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE,                                     -- stored upper-case; NULL for automatic
  name TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('PERCENT', 'FIXED', 'FREE_SHIPPING')),
  value NUMERIC(12,2) NOT NULL DEFAULT 0,
  min_spend NUMERIC(12,2) NOT NULL DEFAULT 0,
  max_uses INT,
  uses INT NOT NULL DEFAULT 0,
  per_customer_limit INT,
  first_order_only BOOLEAN NOT NULL DEFAULT false,
  is_automatic BOOLEAN NOT NULL DEFAULT false,
  allow_with_offers BOOLEAN NOT NULL DEFAULT false,     -- admin confirmed the stacking warning
  affiliate_id UUID REFERENCES web_affiliates(id) ON DELETE SET NULL,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Checkout additions the admin adds (card surcharge %, PayHere fee, ...). None pre-set.
CREATE TABLE IF NOT EXISTS web_checkout_additions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('PERCENT', 'FIXED')),
  value NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_methods TEXT[],                               -- NULL = every method
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS web_shipping_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  district TEXT,                                        -- NULL = everywhere else
  fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  free_over NUMERIC(12,2),
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort INT NOT NULL DEFAULT 0
);

-- ============================================================
-- 5. Gift cards (shared: bought on the web, redeemed in the shop or online)
-- ============================================================
CREATE TABLE IF NOT EXISTS gift_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  initial_amount NUMERIC(12,2) NOT NULL CHECK (initial_amount > 0),
  balance NUMERIC(12,2) NOT NULL CHECK (balance >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'USED', 'VOID')),
  source TEXT NOT NULL DEFAULT 'WEB' CHECK (source IN ('WEB', 'POS')),
  purchaser_customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  recipient_name TEXT NOT NULL DEFAULT '',
  recipient_email TEXT NOT NULL DEFAULT '',
  recipient_phone TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  web_order_id UUID,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gift_card_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_card_id UUID NOT NULL REFERENCES gift_cards(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL,                        -- + load, − redeem
  channel TEXT NOT NULL CHECK (channel IN ('WEB', 'POS')),
  sale_id UUID REFERENCES sales(id) ON DELETE SET NULL,
  web_order_id UUID,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 6. Orders
-- ============================================================
CREATE SEQUENCE IF NOT EXISTS web_order_number_seq START 1001;

CREATE TABLE IF NOT EXISTS web_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,                    -- WEB-1001
  status TEXT NOT NULL DEFAULT 'PLACED' CHECK (status IN (
    'PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'PACKING', 'READY', 'DISPATCHED',
    'DELIVERED', 'COLLECTED', 'CANCELLED', 'FAILED_DELIVERY', 'RETURNED', 'REFUNDED')),
  fulfilment TEXT NOT NULL DEFAULT 'DELIVERY' CHECK (fulfilment IN ('DELIVERY', 'PICKUP')),
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  shipping_address JSONB NOT NULL DEFAULT '{}'::jsonb,
  items_subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0,
  applied_offers JSONB NOT NULL DEFAULT '[]'::jsonb,
  coupon_id UUID REFERENCES web_coupons(id) ON DELETE SET NULL,
  coupon_code TEXT,
  coupon_discount NUMERIC(12,2) NOT NULL DEFAULT 0,
  loyalty_points_used INT NOT NULL DEFAULT 0,
  loyalty_discount NUMERIC(12,2) NOT NULL DEFAULT 0,
  gift_card_id UUID REFERENCES gift_cards(id) ON DELETE SET NULL,
  gift_card_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  shipping_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  additions JSONB NOT NULL DEFAULT '[]'::jsonb,         -- [{id,name,type,value,amount}]
  additions_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL,                         -- PayHere, Koko, MintPay, COD, Online Transfer, Gift Card
  payment_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN (
    'PENDING', 'PAID', 'FAILED', 'COD_PENDING', 'COD_COLLECTED', 'REFUNDED')),
  payment_ref TEXT,
  reserved_until TIMESTAMPTZ,                           -- unpaid online payments release after this
  courier TEXT,
  tracking_number TEXT,
  customer_note TEXT NOT NULL DEFAULT '',
  staff_note TEXT NOT NULL DEFAULT '',
  -- Attribution, captured at the session's first touch and on the order (docs/ecommerce/03 §Analytics)
  source TEXT NOT NULL DEFAULT '',                      -- meta_ads, instagram, facebook, google, direct, ...
  medium TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  ad_id TEXT NOT NULL DEFAULT '',
  attribution JSONB NOT NULL DEFAULT '{}'::jsonb,       -- utm_*, fbclid, referrer, landing page, first/last touch
  sale_id UUID REFERENCES sales(id) ON DELETE SET NULL, -- set when the order is completed into a POS sale
  placed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  dispatched_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_web_orders_status ON web_orders (status, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_web_orders_customer ON web_orders (customer_id, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_web_orders_phone ON web_orders (phone);
CREATE INDEX IF NOT EXISTS idx_web_orders_source ON web_orders (placed_at, source, campaign, ad_id);

CREATE TABLE IF NOT EXISTS web_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES web_orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  group_id UUID REFERENCES web_product_groups(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL DEFAULT '',
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL,
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount NUMERIC(12,2) NOT NULL DEFAULT 0,            -- coupon/loyalty share on this line
  offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0,      -- line total, like sale_items
  offer_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_web_order_items_order ON web_order_items (order_id);

-- Order timeline: who did what, when.
CREATE TABLE IF NOT EXISTS web_order_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES web_orders(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                                   -- STATUS, NOTE, PAYMENT, PRINT, NOTIFY
  from_status TEXT,
  to_status TEXT,
  actor TEXT NOT NULL DEFAULT '',                       -- staff name, 'customer', 'system'
  note TEXT NOT NULL DEFAULT '',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_web_order_events_order ON web_order_events (order_id, created_at);

-- Stock taken off the shelf for an order. ACTIVE = held for the order;
-- CONSUMED = the order became a sale; RELEASED = put back (cancel / expiry / failed payment).
CREATE TABLE IF NOT EXISTS web_stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES web_orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  quantity INT NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_web_reservations_active ON web_stock_reservations (product_id, branch_id) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_web_reservations_order ON web_stock_reservations (order_id);

CREATE TABLE IF NOT EXISTS web_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES web_product_groups(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES web_orders(id) ON DELETE CASCADE,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (group_id, customer_id)
);

-- ============================================================
-- 7. Analytics: daily roll-ups only (raw events never stored: free-tier size + egress)
-- ============================================================
CREATE TABLE IF NOT EXISTS analytics_daily_product (
  day DATE NOT NULL,
  group_id UUID NOT NULL REFERENCES web_product_groups(id) ON DELETE CASCADE,
  views INT NOT NULL DEFAULT 0,
  dwell_seconds BIGINT NOT NULL DEFAULT 0,              -- total time on the product page
  video_plays INT NOT NULL DEFAULT 0,
  video_seconds BIGINT NOT NULL DEFAULT 0,
  video_completes INT NOT NULL DEFAULT 0,
  color_clicks JSONB NOT NULL DEFAULT '{}'::jsonb,      -- {"Black": 12, "Beige": 4}
  size_clicks JSONB NOT NULL DEFAULT '{}'::jsonb,
  add_to_bag INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, group_id)
);

CREATE TABLE IF NOT EXISTS analytics_daily_source (
  day DATE NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  medium TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  ad_id TEXT NOT NULL DEFAULT '',
  sessions INT NOT NULL DEFAULT 0,
  pageviews INT NOT NULL DEFAULT 0,
  engaged_seconds BIGINT NOT NULL DEFAULT 0,
  product_views INT NOT NULL DEFAULT 0,
  add_to_bag INT NOT NULL DEFAULT 0,
  checkouts INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, source, medium, campaign, ad_id)
);

CREATE TABLE IF NOT EXISTS analytics_daily_page (
  day DATE NOT NULL,
  path TEXT NOT NULL,
  views INT NOT NULL DEFAULT 0,
  dwell_seconds BIGINT NOT NULL DEFAULT 0,
  exits INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path)
);

CREATE TABLE IF NOT EXISTS analytics_daily_search (
  day DATE NOT NULL,
  term TEXT NOT NULL,
  searches INT NOT NULL DEFAULT 0,
  zero_results INT NOT NULL DEFAULT 0,
  PRIMARY KEY (day, term)
);

-- "People on the site now": one row per active browser session, purged after 10 minutes.
CREATE TABLE IF NOT EXISTS analytics_live_sessions (
  session_id TEXT PRIMARY KEY,
  path TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Meta ads insights, synced daily (campaign / ad set / ad).
CREATE TABLE IF NOT EXISTS analytics_meta_daily (
  day DATE NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('CAMPAIGN', 'ADSET', 'AD')),
  entity_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  campaign_id TEXT NOT NULL DEFAULT '',
  adset_id TEXT NOT NULL DEFAULT '',
  spend NUMERIC(12,2) NOT NULL DEFAULT 0,
  impressions INT NOT NULL DEFAULT 0,
  reach INT NOT NULL DEFAULT 0,
  clicks INT NOT NULL DEFAULT 0,
  link_clicks INT NOT NULL DEFAULT 0,
  video_views INT NOT NULL DEFAULT 0,
  meta_purchases INT NOT NULL DEFAULT 0,
  meta_revenue NUMERIC(12,2) NOT NULL DEFAULT 0,
  raw JSONB NOT NULL DEFAULT '{}'::jsonb,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (day, level, entity_id)
);

-- Organic Instagram / Facebook posts with their latest metrics.
CREATE TABLE IF NOT EXISTS analytics_social_posts (
  platform TEXT NOT NULL CHECK (platform IN ('INSTAGRAM', 'FACEBOOK', 'TIKTOK')),
  post_id TEXT NOT NULL,
  posted_at TIMESTAMPTZ,
  permalink TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL DEFAULT '',
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,           -- reach, impressions, likes, comments, shares, saves, views
  synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (platform, post_id)
);

-- Google Search Console: which searches (e.g. "hoard lavish") brought clicks.
CREATE TABLE IF NOT EXISTS analytics_search_console_daily (
  day DATE NOT NULL,
  query TEXT NOT NULL,
  clicks INT NOT NULL DEFAULT 0,
  impressions INT NOT NULL DEFAULT 0,
  position NUMERIC(6,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (day, query)
);

-- Tracked links made in the POS link builder (a post, a story, an influencer, an SMS).
CREATE TABLE IF NOT EXISTS analytics_tracked_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  destination TEXT NOT NULL,
  source TEXT NOT NULL,
  medium TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 8. Functions
-- ============================================================

-- Group key from a POS product name. The variation builder names variants
-- "<base> — <colour> / <size>"; older rows use "<base> - <size>" or "<base>-<size>".
--   "NT RELAX PANT — Black / 32"  → "NT RELAX PANT"
--   "02 LINEN PANT - M"           → "02 LINEN PANT"
--   "03 LINEN PANT-30"            → "03 LINEN PANT"   (only when the tail is the size)
--   "ARMAF UNTOLD 105 ml"         → "ARMAF UNTOLD 105 ML"
CREATE OR REPLACE FUNCTION fn_web_group_key(p_name TEXT, p_size TEXT DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v TEXT := trim(COALESCE(p_name, ''));
  v_tail TEXT;
  v_size TEXT := upper(trim(COALESCE(p_size, '')));
BEGIN
  IF position('—' IN v) > 0 THEN
    v := split_part(v, '—', 1);
  ELSE
    v_tail := upper(trim(substring(v FROM '-\s*([^-]+)\s*$')));
    IF v_tail IS NOT NULL AND (
         (v_size <> '' AND (v_tail = v_size OR right(v_tail, length(v_size) + 1) = ' ' || v_size))
         OR v_tail ~ '^(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|4XL|\d{2})$'
       ) THEN
      -- "02 LINEN PANT - M", "LOUNGE PANT - BLACK S" (tail ends with the size)
      v := regexp_replace(v, '-\s*[^-]+\s*$', '');
    ELSIF v_size <> '' AND right(upper(v), length(v_size) + 1) = ' ' || v_size THEN
      -- "BASE SHORT M", "REXT SHORT 30": size appended with a space
      v := left(v, length(v) - length(v_size));
    END IF;
  END IF;
  RETURN upper(regexp_replace(trim(v), '\s+', ' ', 'g'));
END;
$$;

CREATE OR REPLACE FUNCTION fn_web_slugify(p_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(NULLIF(trim(BOTH '-' FROM regexp_replace(lower(COALESCE(p_text, '')), '[^a-z0-9]+', '-', 'g')), ''), 'product');
$$;

-- The "On website" tick for one POS product. Finds or creates its web product by
-- group key, then publishes or unpublishes the variant. Returns the group id.
CREATE OR REPLACE FUNCTION fn_web_set_product_published(p_product_id UUID, p_published BOOLEAN)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name TEXT;
  v_size TEXT;
  v_key TEXT;
  v_group_id UUID;
  v_slug TEXT;
  v_n INT := 1;
BEGIN
  PERFORM device_auth.assert_shop_writer();
  SELECT name, size INTO v_name, v_size FROM products WHERE id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product % not found', p_product_id;
  END IF;

  SELECT group_id INTO v_group_id FROM web_product_variants WHERE product_id = p_product_id;

  IF v_group_id IS NULL THEN
    v_key := fn_web_group_key(v_name, v_size);
    SELECT id INTO v_group_id FROM web_product_groups WHERE group_key = v_key;
    IF v_group_id IS NULL THEN
      v_slug := fn_web_slugify(v_key);
      WHILE EXISTS (SELECT 1 FROM web_product_groups WHERE slug = v_slug) LOOP
        v_n := v_n + 1;
        v_slug := fn_web_slugify(v_key) || '-' || v_n;
      END LOOP;
      INSERT INTO web_product_groups (group_key, slug, title)
      VALUES (v_key, v_slug, initcap(lower(v_key)))
      ON CONFLICT (group_key) DO NOTHING
      RETURNING id INTO v_group_id;
      IF v_group_id IS NULL THEN
        SELECT id INTO v_group_id FROM web_product_groups WHERE group_key = v_key;
      END IF;
    END IF;
    INSERT INTO web_product_variants (product_id, group_id, is_published)
    VALUES (p_product_id, v_group_id, p_published);
  ELSE
    UPDATE web_product_variants
    SET is_published = p_published, updated_at = now()
    WHERE product_id = p_product_id;
  END IF;

  RETURN v_group_id;
END;
$$;

-- Move a variant to another web product (manual fix of the automatic grouping).
CREATE OR REPLACE FUNCTION fn_web_move_variant(p_product_id UUID, p_group_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE web_product_variants SET group_id = p_group_id, updated_at = now() WHERE product_id = p_product_id;
$$;

-- Put back the stock of every ACTIVE reservation of an order (cancel, expiry,
-- failed payment, refused delivery). Idempotent: a second call finds nothing ACTIVE.
CREATE OR REPLACE FUNCTION fn_web_release_order(p_order_id UUID, p_new_status TEXT, p_actor TEXT DEFAULT 'system', p_note TEXT DEFAULT '')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r RECORD;
  v_order web_orders%ROWTYPE;
  v_branch_name TEXT;
  v_released INT := 0;
BEGIN
  PERFORM device_auth.assert_shop_writer();
  SELECT * INTO v_order FROM web_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;
  SELECT name INTO v_branch_name FROM branches WHERE id = v_order.branch_id;

  FOR r IN
    SELECT res.*, p.name AS product_name
    FROM web_stock_reservations res JOIN products p ON p.id = res.product_id
    WHERE res.order_id = p_order_id AND res.status = 'ACTIVE'
    ORDER BY res.product_id
    FOR UPDATE OF res
  LOOP
    UPDATE product_branch_stock SET quantity = quantity + r.quantity
    WHERE product_id = r.product_id AND branch_id = r.branch_id;
    INSERT INTO stock_movements (product_id, product_name, branch_id, branch_name, type, quantity, reason, date)
    VALUES (r.product_id, r.product_name, r.branch_id, COALESCE(v_branch_name, ''), 'IN', r.quantity,
            'Web order ' || v_order.order_number || ' released', now());
    UPDATE web_stock_reservations SET status = 'RELEASED', closed_at = now() WHERE id = r.id;
    v_released := v_released + 1;
  END LOOP;

  -- Only the call that actually put stock back also returns the gift card amount and the
  -- coupon use, so calling this twice can't refund twice.
  IF v_released > 0 THEN
    IF v_order.gift_card_id IS NOT NULL AND v_order.gift_card_amount > 0 THEN
      UPDATE gift_cards
      SET balance = balance + v_order.gift_card_amount,
          status = CASE WHEN status = 'USED' THEN 'ACTIVE' ELSE status END
      WHERE id = v_order.gift_card_id;
      INSERT INTO gift_card_transactions (gift_card_id, amount, channel, web_order_id, note)
      VALUES (v_order.gift_card_id, v_order.gift_card_amount, 'WEB', p_order_id,
              'Order ' || v_order.order_number || ' released');
    END IF;
    IF v_order.coupon_id IS NOT NULL THEN
      UPDATE web_coupons SET uses = GREATEST(0, uses - 1), updated_at = now() WHERE id = v_order.coupon_id;
    END IF;
  END IF;

  IF p_new_status IS NOT NULL AND p_new_status <> v_order.status THEN
    UPDATE web_orders
    SET status = p_new_status,
        cancelled_at = CASE WHEN p_new_status = 'CANCELLED' THEN now() ELSE cancelled_at END,
        updated_at = now()
    WHERE id = p_order_id;
    INSERT INTO web_order_events (order_id, type, from_status, to_status, actor, note)
    VALUES (p_order_id, 'STATUS', v_order.status, p_new_status, p_actor, p_note);
  END IF;
END;
$$;

-- Unpaid online payments past reserved_until: cancel and put the stock back.
CREATE OR REPLACE FUNCTION fn_web_release_expired()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r RECORD;
  n INT := 0;
BEGIN
  FOR r IN
    SELECT id FROM web_orders
    WHERE status = 'PENDING_PAYMENT' AND reserved_until IS NOT NULL AND reserved_until < now()
    ORDER BY placed_at
    LIMIT 200
  LOOP
    PERFORM fn_web_release_order(r.id, 'CANCELLED', 'system', 'Payment not completed in time');
    n := n + 1;
  END LOOP;
  DELETE FROM analytics_live_sessions WHERE last_seen_at < now() - interval '10 minutes';
  RETURN n;
END;
$$;

-- Place an order and take its stock off the shelf in one transaction, so the POS
-- can't sell a unit the website just sold (and vice versa). Totals are computed by
-- the website server (it owns pricing, offers and coupons); this function owns stock.
--
-- p_order: web_orders columns as JSON (customer, address, money fields, payment,
--          attribution). p_items: [{product_id, group_id, quantity, unit_price,
--          discount, offer_discount, offer_id}]. Product name/sku/size/colour/cost are
--          snapshotted here from products, never trusted from the caller.
-- Raises 'OUT_OF_STOCK:<product_id>:<available>' when a line can't be filled.
CREATE OR REPLACE FUNCTION fn_web_place_order(p_order JSONB, p_items JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings web_settings%ROWTYPE;
  v_branch_id UUID;
  v_branch_name TEXT;
  v_order_id UUID;
  v_order_number TEXT;
  v_status TEXT;
  v_item JSONB;
  v_qty INT;
  v_have INT;
  v_product products%ROWTYPE;
  v_total_cost NUMERIC(12,2) := 0;
  v_coupon_id UUID := NULLIF(p_order->>'coupon_id', '')::UUID;
  v_gift_id UUID := NULLIF(p_order->>'gift_card_id', '')::UUID;
  v_gift_amt NUMERIC(12,2) := COALESCE((p_order->>'gift_card_amount')::NUMERIC, 0);
  v_gc gift_cards%ROWTYPE;
BEGIN
  PERFORM fn_web_release_expired();

  SELECT * INTO v_settings FROM web_settings WHERE id = 1;
  v_branch_id := COALESCE((p_order->>'branch_id')::UUID, v_settings.fulfilment_branch_id);
  IF v_branch_id IS NULL THEN
    RAISE EXCEPTION 'No fulfilment branch set in web_settings';
  END IF;
  SELECT name INTO v_branch_name FROM branches WHERE id = v_branch_id;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order has no items';
  END IF;

  v_status := CASE WHEN p_order->>'payment_method' IN ('PayHere', 'Koko', 'MintPay')
                   THEN 'PENDING_PAYMENT' ELSE 'PLACED' END;
  v_order_number := 'WEB-' || nextval('web_order_number_seq');

  INSERT INTO web_orders (
    order_number, status, fulfilment, branch_id, customer_id, customer_name, phone, email,
    shipping_address, items_subtotal, offer_discount, applied_offers, coupon_id, coupon_code,
    coupon_discount, loyalty_points_used, loyalty_discount, gift_card_id, gift_card_amount,
    shipping_fee, additions, additions_total, total_amount, payment_method, payment_status,
    reserved_until, customer_note, source, medium, campaign, ad_id, attribution
  ) VALUES (
    v_order_number, v_status, COALESCE(p_order->>'fulfilment', 'DELIVERY'), v_branch_id,
    NULLIF(p_order->>'customer_id', '')::UUID, COALESCE(p_order->>'customer_name', ''),
    COALESCE(p_order->>'phone', ''), COALESCE(p_order->>'email', ''),
    COALESCE(p_order->'shipping_address', '{}'::jsonb),
    COALESCE((p_order->>'items_subtotal')::NUMERIC, 0), COALESCE((p_order->>'offer_discount')::NUMERIC, 0),
    COALESCE(p_order->'applied_offers', '[]'::jsonb),
    NULLIF(p_order->>'coupon_id', '')::UUID, NULLIF(p_order->>'coupon_code', ''),
    COALESCE((p_order->>'coupon_discount')::NUMERIC, 0),
    COALESCE((p_order->>'loyalty_points_used')::INT, 0), COALESCE((p_order->>'loyalty_discount')::NUMERIC, 0),
    NULLIF(p_order->>'gift_card_id', '')::UUID, COALESCE((p_order->>'gift_card_amount')::NUMERIC, 0),
    COALESCE((p_order->>'shipping_fee')::NUMERIC, 0),
    COALESCE(p_order->'additions', '[]'::jsonb), COALESCE((p_order->>'additions_total')::NUMERIC, 0),
    COALESCE((p_order->>'total_amount')::NUMERIC, 0),
    p_order->>'payment_method',
    CASE WHEN p_order->>'payment_method' = 'COD' THEN 'COD_PENDING' ELSE 'PENDING' END,
    CASE WHEN v_status = 'PENDING_PAYMENT'
         THEN now() + make_interval(mins => v_settings.reservation_minutes) END,
    COALESCE(p_order->>'customer_note', ''),
    COALESCE(p_order->>'source', ''), COALESCE(p_order->>'medium', ''),
    COALESCE(p_order->>'campaign', ''), COALESCE(p_order->>'ad_id', ''),
    COALESCE(p_order->'attribution', '{}'::jsonb)
  ) RETURNING id INTO v_order_id;

  -- Lock stock rows in a fixed order (by product id) so two orders can't deadlock.
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'product_id'
  LOOP
    v_qty := (v_item->>'quantity')::INT;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Bad quantity for product %', v_item->>'product_id';
    END IF;

    SELECT * INTO v_product FROM products WHERE id = (v_item->>'product_id')::UUID;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'OUT_OF_STOCK:%:0', v_item->>'product_id';
    END IF;

    SELECT quantity INTO v_have FROM product_branch_stock
    WHERE product_id = v_product.id AND branch_id = v_branch_id
    FOR UPDATE;

    IF COALESCE(v_have, 0) < v_qty THEN
      RAISE EXCEPTION 'OUT_OF_STOCK:%:%', v_product.id, COALESCE(v_have, 0);
    END IF;

    UPDATE product_branch_stock SET quantity = quantity - v_qty
    WHERE product_id = v_product.id AND branch_id = v_branch_id;

    INSERT INTO web_stock_reservations (order_id, product_id, branch_id, quantity)
    VALUES (v_order_id, v_product.id, v_branch_id, v_qty);

    INSERT INTO stock_movements (product_id, product_name, branch_id, branch_name, type, quantity, reason, date)
    VALUES (v_product.id, v_product.name, v_branch_id, COALESCE(v_branch_name, ''), 'OUT', v_qty,
            'Web order ' || v_order_number || ' reserved', now());

    INSERT INTO web_order_items (
      order_id, product_id, group_id, product_name, sku, size, color, barcode,
      quantity, unit_price, cost_price, discount, offer_discount, offer_id
    ) VALUES (
      v_order_id, v_product.id, NULLIF(v_item->>'group_id', '')::UUID, v_product.name,
      COALESCE(v_product.sku, ''), COALESCE(v_product.size, ''), COALESCE(v_product.color, ''),
      COALESCE(v_product.barcode, ''), v_qty,
      (v_item->>'unit_price')::NUMERIC, v_product.cost_price,
      COALESCE((v_item->>'discount')::NUMERIC, 0), COALESCE((v_item->>'offer_discount')::NUMERIC, 0),
      NULLIF(v_item->>'offer_id', '')
    );

    v_total_cost := v_total_cost + v_product.cost_price * v_qty;
  END LOOP;

  UPDATE web_orders SET total_cost = v_total_cost WHERE id = v_order_id;

  -- A coupon use is counted here, under the row lock, so max_uses can't be beaten by two orders at once.
  IF v_coupon_id IS NOT NULL THEN
    UPDATE web_coupons SET uses = uses + 1, updated_at = now()
    WHERE id = v_coupon_id AND is_active AND (max_uses IS NULL OR uses < max_uses);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'COUPON_UNAVAILABLE';
    END IF;
  END IF;

  -- Gift card: take the amount off the card in the same transaction as the stock.
  IF v_gift_id IS NOT NULL AND v_gift_amt > 0 THEN
    SELECT * INTO v_gc FROM gift_cards WHERE id = v_gift_id FOR UPDATE;
    IF NOT FOUND OR v_gc.status <> 'ACTIVE' OR (v_gc.expires_at IS NOT NULL AND v_gc.expires_at < now()) THEN
      RAISE EXCEPTION 'GIFT_CARD_INVALID';
    END IF;
    IF v_gc.balance < v_gift_amt THEN
      RAISE EXCEPTION 'GIFT_CARD_BALANCE:%', v_gc.balance;
    END IF;
    UPDATE gift_cards
    SET balance = balance - v_gift_amt,
        status = CASE WHEN balance - v_gift_amt = 0 THEN 'USED' ELSE status END
    WHERE id = v_gift_id;
    INSERT INTO gift_card_transactions (gift_card_id, amount, channel, web_order_id, note)
    VALUES (v_gift_id, -v_gift_amt, 'WEB', v_order_id, 'Order ' || v_order_number);
  END IF;

  INSERT INTO web_order_events (order_id, type, to_status, actor, note)
  VALUES (v_order_id, 'STATUS', v_status, 'customer', 'Order placed on the website');

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_order_number, 'status', v_status);
END;
$$;

-- Complete a web order into a normal POS sale (channel WEB), so every existing
-- report counts it. The stock already left the shelf at order time, so this does
-- NOT touch product_branch_stock; it marks the reservations CONSUMED instead.
-- Called when a prepaid order is dispatched/collected or a COD order is delivered.
CREATE OR REPLACE FUNCTION fn_web_complete_order(p_order_id UUID, p_actor TEXT DEFAULT 'system')
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order web_orders%ROWTYPE;
  v_sale_id UUID;
  v_branch_name TEXT;
  v_pm payment_method;
  v_discount NUMERIC(12,2);
BEGIN
  PERFORM device_auth.assert_shop_writer();
  SELECT * INTO v_order FROM web_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;
  IF v_order.sale_id IS NOT NULL THEN
    RETURN v_order.sale_id;                              -- already completed
  END IF;
  IF v_order.status IN ('CANCELLED', 'PENDING_PAYMENT', 'REFUNDED', 'RETURNED') THEN
    RAISE EXCEPTION 'Order % is % and cannot become a sale', v_order.order_number, v_order.status;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM web_stock_reservations WHERE order_id = p_order_id AND status = 'ACTIVE') THEN
    RAISE EXCEPTION 'Order % has no reserved stock left', v_order.order_number;
  END IF;

  SELECT name INTO v_branch_name FROM branches WHERE id = v_order.branch_id;
  v_pm := CASE v_order.payment_method
            WHEN 'PayHere' THEN 'PayHere'::payment_method
            WHEN 'MintPay' THEN 'MintPay'::payment_method
            WHEN 'Koko' THEN 'Koko'::payment_method
            WHEN 'COD' THEN 'COD'::payment_method
            WHEN 'Gift Card' THEN 'Gift Card'::payment_method
            ELSE 'Online Transfer'::payment_method
          END;
  -- Manual-style discounts on the sale: coupon + loyalty + gift card part paid.
  v_discount := v_order.coupon_discount + v_order.loyalty_discount;

  INSERT INTO sales (
    invoice_number, date, subtotal, discount, tax, total_amount, total_cost,
    payment_method, customer_id, customer_name, branch_id, branch_name,
    cash_amount, card_amount, offer_discount, applied_offers, channel, web_order_id
  ) VALUES (
    v_order.order_number, now(), v_order.items_subtotal, v_discount, 0, v_order.total_amount,
    v_order.total_cost, v_pm, v_order.customer_id, NULLIF(v_order.customer_name, ''),
    v_order.branch_id, COALESCE(v_branch_name, ''),
    0, v_order.total_amount, v_order.offer_discount, v_order.applied_offers, 'WEB', v_order.id
  ) RETURNING id INTO v_sale_id;

  INSERT INTO sale_items (
    sale_id, product_id, product_name, quantity, price, cost_price, discount,
    sku, size, color, barcode, offer_discount, offer_id
  )
  SELECT v_sale_id, i.product_id, i.product_name, i.quantity, i.unit_price, i.cost_price, i.discount,
         NULLIF(i.sku, ''), NULLIF(i.size, ''), NULLIF(i.color, ''), NULLIF(i.barcode, ''),
         i.offer_discount, i.offer_id
  FROM web_order_items i
  WHERE i.order_id = p_order_id AND i.product_id IS NOT NULL;

  UPDATE web_stock_reservations SET status = 'CONSUMED', closed_at = now()
  WHERE order_id = p_order_id AND status = 'ACTIVE';

  IF v_order.customer_id IS NOT NULL THEN
    UPDATE customers
    SET total_spent = total_spent + v_order.total_amount,
        loyalty_points = GREATEST(0, loyalty_points - v_order.loyalty_points_used)
                         + FLOOR(v_order.total_amount / 10)::INT
    WHERE id = v_order.customer_id;
  END IF;

  UPDATE web_orders SET sale_id = v_sale_id, completed_at = now(), updated_at = now() WHERE id = p_order_id;
  INSERT INTO web_order_events (order_id, type, actor, note, data)
  VALUES (p_order_id, 'SALE', p_actor, 'Recorded as sale ' || v_order.order_number, jsonb_build_object('sale_id', v_sale_id));

  RETURN v_sale_id;
END;
$$;

-- Website analytics ingest: the Next.js server sums a batch of browser events and
-- sends one call. Everything is an increment into a daily roll-up row.
-- p_batch: {day, products:[{group_id, views, dwell_seconds, video_plays, video_seconds,
--   video_completes, add_to_bag, color_clicks:{}, size_clicks:{}}], sources:[{source, medium,
--   campaign, ad_id, sessions, pageviews, engaged_seconds, product_views, add_to_bag, checkouts}],
--   pages:[{path, views, dwell_seconds, exits}], searches:[{term, searches, zero_results}],
--   live:[{session_id, path, source}]}
CREATE OR REPLACE FUNCTION fn_analytics_ingest(p_batch JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_day DATE := COALESCE((p_batch->>'day')::DATE, (now() AT TIME ZONE 'Asia/Colombo')::DATE);
  r JSONB;
BEGIN
  FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_batch->'products', '[]'::jsonb)) LOOP
    INSERT INTO analytics_daily_product AS t (day, group_id, views, dwell_seconds, video_plays, video_seconds,
      video_completes, add_to_bag, color_clicks, size_clicks)
    SELECT v_day, (r->>'group_id')::UUID, COALESCE((r->>'views')::INT, 0), COALESCE((r->>'dwell_seconds')::BIGINT, 0),
      COALESCE((r->>'video_plays')::INT, 0), COALESCE((r->>'video_seconds')::BIGINT, 0),
      COALESCE((r->>'video_completes')::INT, 0), COALESCE((r->>'add_to_bag')::INT, 0),
      COALESCE(r->'color_clicks', '{}'::jsonb), COALESCE(r->'size_clicks', '{}'::jsonb)
    WHERE EXISTS (SELECT 1 FROM web_product_groups g WHERE g.id = (r->>'group_id')::UUID)
    ON CONFLICT (day, group_id) DO UPDATE SET
      views = t.views + EXCLUDED.views,
      dwell_seconds = t.dwell_seconds + EXCLUDED.dwell_seconds,
      video_plays = t.video_plays + EXCLUDED.video_plays,
      video_seconds = t.video_seconds + EXCLUDED.video_seconds,
      video_completes = t.video_completes + EXCLUDED.video_completes,
      add_to_bag = t.add_to_bag + EXCLUDED.add_to_bag,
      color_clicks = (SELECT COALESCE(jsonb_object_agg(k, s), '{}'::jsonb) FROM (
          SELECT k, SUM(v::INT) AS s FROM (
            SELECT key AS k, value AS v FROM jsonb_each_text(t.color_clicks)
            UNION ALL SELECT key, value FROM jsonb_each_text(EXCLUDED.color_clicks)) x GROUP BY k) y),
      size_clicks = (SELECT COALESCE(jsonb_object_agg(k, s), '{}'::jsonb) FROM (
          SELECT k, SUM(v::INT) AS s FROM (
            SELECT key AS k, value AS v FROM jsonb_each_text(t.size_clicks)
            UNION ALL SELECT key, value FROM jsonb_each_text(EXCLUDED.size_clicks)) x GROUP BY k) y);
  END LOOP;

  FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_batch->'sources', '[]'::jsonb)) LOOP
    INSERT INTO analytics_daily_source AS t (day, source, medium, campaign, ad_id, sessions, pageviews,
      engaged_seconds, product_views, add_to_bag, checkouts)
    VALUES (v_day, left(COALESCE(r->>'source', ''), 80), left(COALESCE(r->>'medium', ''), 80),
      left(COALESCE(r->>'campaign', ''), 160), left(COALESCE(r->>'ad_id', ''), 80),
      COALESCE((r->>'sessions')::INT, 0), COALESCE((r->>'pageviews')::INT, 0),
      COALESCE((r->>'engaged_seconds')::BIGINT, 0), COALESCE((r->>'product_views')::INT, 0),
      COALESCE((r->>'add_to_bag')::INT, 0), COALESCE((r->>'checkouts')::INT, 0))
    ON CONFLICT (day, source, medium, campaign, ad_id) DO UPDATE SET
      sessions = t.sessions + EXCLUDED.sessions,
      pageviews = t.pageviews + EXCLUDED.pageviews,
      engaged_seconds = t.engaged_seconds + EXCLUDED.engaged_seconds,
      product_views = t.product_views + EXCLUDED.product_views,
      add_to_bag = t.add_to_bag + EXCLUDED.add_to_bag,
      checkouts = t.checkouts + EXCLUDED.checkouts;
  END LOOP;

  FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_batch->'pages', '[]'::jsonb)) LOOP
    INSERT INTO analytics_daily_page AS t (day, path, views, dwell_seconds, exits)
    VALUES (v_day, left(COALESCE(r->>'path', '/'), 200), COALESCE((r->>'views')::INT, 0),
      COALESCE((r->>'dwell_seconds')::BIGINT, 0), COALESCE((r->>'exits')::INT, 0))
    ON CONFLICT (day, path) DO UPDATE SET
      views = t.views + EXCLUDED.views,
      dwell_seconds = t.dwell_seconds + EXCLUDED.dwell_seconds,
      exits = t.exits + EXCLUDED.exits;
  END LOOP;

  FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_batch->'searches', '[]'::jsonb)) LOOP
    INSERT INTO analytics_daily_search AS t (day, term, searches, zero_results)
    VALUES (v_day, left(lower(trim(COALESCE(r->>'term', ''))), 100), COALESCE((r->>'searches')::INT, 0),
      COALESCE((r->>'zero_results')::INT, 0))
    ON CONFLICT (day, term) DO UPDATE SET
      searches = t.searches + EXCLUDED.searches,
      zero_results = t.zero_results + EXCLUDED.zero_results;
  END LOOP;

  FOR r IN SELECT * FROM jsonb_array_elements(COALESCE(p_batch->'live', '[]'::jsonb)) LOOP
    INSERT INTO analytics_live_sessions (session_id, path, source, last_seen_at)
    VALUES (left(r->>'session_id', 64), left(COALESCE(r->>'path', ''), 200), left(COALESCE(r->>'source', ''), 80), now())
    ON CONFLICT (session_id) DO UPDATE SET path = EXCLUDED.path, last_seen_at = now();
  END LOOP;
END;
$$;

-- The shop's customer record for a phone number (matched on the last 9 digits, so
-- 0771234567, +94771234567 and 94771234567 are one person). Creates it when new.
CREATE OR REPLACE FUNCTION fn_web_upsert_customer(p_phone TEXT, p_name TEXT, p_email TEXT DEFAULT '')
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_digits TEXT := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  v_tail TEXT := right(v_digits, 9);
  v_id UUID;
BEGIN
  IF length(v_tail) < 9 THEN
    RAISE EXCEPTION 'A valid phone number is needed';
  END IF;
  SELECT id INTO v_id FROM customers
  WHERE right(regexp_replace(COALESCE(phone, ''), '\D', '', 'g'), 9) = v_tail
  ORDER BY created_at LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO customers (name, phone, email)
    VALUES (COALESCE(NULLIF(trim(p_name), ''), 'Website customer'), '0' || v_tail, COALESCE(p_email, ''))
    RETURNING id INTO v_id;
  ELSIF NULLIF(trim(COALESCE(p_email, '')), '') IS NOT NULL THEN
    UPDATE customers SET email = p_email WHERE id = v_id AND COALESCE(email, '') = '';
  END IF;
  RETURN v_id;
END;
$$;

-- Payment arrived (bank transfer checked by staff, or the PayHere/Koko/MintPay notification).
-- An order waiting for online payment becomes PLACED and stops expiring.
CREATE OR REPLACE FUNCTION fn_web_mark_paid(p_order_id UUID, p_ref TEXT DEFAULT NULL, p_actor TEXT DEFAULT 'system')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order web_orders%ROWTYPE;
BEGIN
  PERFORM device_auth.assert_shop_writer();
  SELECT * INTO v_order FROM web_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;
  IF v_order.payment_status = 'PAID' THEN
    RETURN;
  END IF;
  IF v_order.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Order % was cancelled and its stock released', v_order.order_number;
  END IF;
  UPDATE web_orders
  SET payment_status = 'PAID', paid_at = now(), payment_ref = COALESCE(p_ref, payment_ref),
      reserved_until = NULL, updated_at = now(),
      status = CASE WHEN status = 'PENDING_PAYMENT' THEN 'PLACED' ELSE status END
  WHERE id = p_order_id;
  INSERT INTO web_order_events (order_id, type, from_status, to_status, actor, note)
  VALUES (p_order_id, 'PAYMENT', v_order.status,
          CASE WHEN v_order.status = 'PENDING_PAYMENT' THEN 'PLACED' ELSE v_order.status END,
          p_actor, 'Payment received' || COALESCE(' (' || NULLIF(p_ref, '') || ')', ''));
END;
$$;

-- Move an order along its lifecycle from the POS (or the store for cancellations).
-- Rules: delivery goes READY → DISPATCHED → DELIVERED, pick-up goes READY → COLLECTED. A prepaid
-- order becomes a POS sale when it is dispatched or collected; a COD order when it is delivered
-- or collected (and its cash is marked collected). Cancelling or a failed delivery puts the stock
-- back. Anything else is refused.
CREATE OR REPLACE FUNCTION fn_web_set_order_status(
  p_order_id UUID, p_status TEXT, p_actor TEXT DEFAULT 'staff', p_note TEXT DEFAULT '',
  p_courier TEXT DEFAULT NULL, p_tracking TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order web_orders%ROWTYPE;
  v_ok BOOLEAN;
  v_sale UUID;
  v_complete BOOLEAN := false;
BEGIN
  PERFORM device_auth.assert_shop_writer();
  SELECT * INTO v_order FROM web_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;

  v_ok := CASE v_order.status
    WHEN 'PENDING_PAYMENT' THEN p_status IN ('CANCELLED')
    WHEN 'PLACED'          THEN p_status IN ('CONFIRMED', 'CANCELLED')
    WHEN 'CONFIRMED'       THEN p_status IN ('PACKING', 'CANCELLED')
    WHEN 'PACKING'         THEN p_status IN ('READY', 'CANCELLED')
    WHEN 'READY'           THEN (v_order.fulfilment = 'DELIVERY' AND p_status = 'DISPATCHED')
                             OR (v_order.fulfilment = 'PICKUP' AND p_status = 'COLLECTED')
                             OR p_status = 'CANCELLED'
    WHEN 'DISPATCHED'      THEN p_status IN ('DELIVERED', 'FAILED_DELIVERY')
    ELSE false
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'BAD_TRANSITION:%:%', v_order.status, p_status;
  END IF;

  IF p_status IN ('CANCELLED', 'FAILED_DELIVERY') THEN
    PERFORM fn_web_release_order(p_order_id, p_status, p_actor, p_note);
    RETURN jsonb_build_object('status', p_status);
  END IF;

  -- Nothing leaves the shop before it is paid for or is cash on delivery.
  IF p_status IN ('DISPATCHED', 'COLLECTED') AND v_order.payment_status NOT IN ('PAID', 'COD_PENDING') THEN
    RAISE EXCEPTION 'NOT_PAID:%', v_order.order_number;
  END IF;

  v_complete := (p_status = 'DISPATCHED' AND v_order.payment_status = 'PAID')
             OR (p_status = 'COLLECTED')
             OR (p_status = 'DELIVERED');

  UPDATE web_orders
  SET status = p_status,
      courier = COALESCE(NULLIF(p_courier, ''), courier),
      tracking_number = COALESCE(NULLIF(p_tracking, ''), tracking_number),
      dispatched_at = CASE WHEN p_status = 'DISPATCHED' THEN now() ELSE dispatched_at END,
      payment_status = CASE WHEN v_complete AND payment_status = 'COD_PENDING' THEN 'COD_COLLECTED' ELSE payment_status END,
      paid_at = CASE WHEN v_complete AND payment_status = 'COD_PENDING' THEN now() ELSE paid_at END,
      updated_at = now()
  WHERE id = p_order_id;
  INSERT INTO web_order_events (order_id, type, from_status, to_status, actor, note, data)
  VALUES (p_order_id, 'STATUS', v_order.status, p_status, p_actor, COALESCE(p_note, ''),
          jsonb_build_object('courier', p_courier, 'tracking', p_tracking));

  IF v_complete THEN
    v_sale := fn_web_complete_order(p_order_id, p_actor);
  END IF;
  RETURN jsonb_build_object('status', p_status, 'sale_id', v_sale);
END;
$$;

-- Reserved-for-web quantity per product and branch, for the POS Inventory and till.
CREATE OR REPLACE VIEW v_web_reserved_stock
WITH (security_invoker = true) AS
SELECT product_id, branch_id, SUM(quantity)::INT AS reserved
FROM web_stock_reservations
WHERE status = 'ACTIVE'
GROUP BY product_id, branch_id;

-- ============================================================
-- 9. Security: RLS on, shop devices manage, anon nothing
-- ============================================================
DO $$
DECLARE
  t TEXT;
  s TEXT := current_schema();
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'web_settings', 'web_product_groups', 'web_product_variants', 'web_media', 'web_collections',
    'web_collection_items', 'web_content_blocks', 'web_otp_codes', 'web_customer_sessions',
    'web_customer_addresses', 'web_back_in_stock', 'web_newsletter', 'web_affiliates', 'web_coupons',
    'web_checkout_additions', 'web_shipping_rates', 'gift_cards', 'gift_card_transactions',
    'web_orders', 'web_order_items', 'web_order_events', 'web_stock_reservations', 'web_reviews',
    'analytics_daily_product', 'analytics_daily_source', 'analytics_daily_page', 'analytics_daily_search',
    'analytics_live_sessions', 'analytics_meta_daily', 'analytics_social_posts',
    'analytics_search_console_daily', 'analytics_tracked_links'
  ] LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', s, t);
    EXECUTE format('REVOKE ALL ON %I.%I FROM anon', s, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I.%I TO authenticated', s, t);
    EXECUTE format('DROP POLICY IF EXISTS "Shop devices manage" ON %I.%I', s, t);
    EXECUTE format('CREATE POLICY "Shop devices manage" ON %I.%I FOR ALL TO authenticated
                    USING ((SELECT device_auth.is_shop_device()))
                    WITH CHECK ((SELECT device_auth.is_shop_device()))', s, t);
  END LOOP;
END $$;

-- Secrets never leave the server, even to shop devices.
REVOKE SELECT ON web_otp_codes FROM authenticated;
REVOKE SELECT ON web_customer_sessions FROM authenticated;

REVOKE ALL ON SEQUENCE web_order_number_seq FROM anon;
GRANT SELECT ON v_web_reserved_stock TO authenticated;
REVOKE ALL ON v_web_reserved_stock FROM anon;

-- Website-only functions: the Next.js server (service_role) only.
REVOKE ALL ON FUNCTION fn_web_place_order(JSONB, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fn_web_release_expired() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION fn_analytics_ingest(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_web_place_order(JSONB, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION fn_web_release_expired() TO service_role;
GRANT EXECUTE ON FUNCTION fn_analytics_ingest(JSONB) TO service_role;

-- Shared by the POS Website section (shop devices) and the website server.
REVOKE ALL ON FUNCTION fn_web_set_product_published(UUID, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fn_web_move_variant(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fn_web_release_order(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fn_web_complete_order(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_web_set_product_published(UUID, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION fn_web_move_variant(UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION fn_web_release_order(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION fn_web_complete_order(UUID, TEXT) TO authenticated, service_role;
REVOKE ALL ON FUNCTION fn_web_upsert_customer(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION fn_web_upsert_customer(TEXT, TEXT, TEXT) TO service_role;
REVOKE ALL ON FUNCTION fn_web_mark_paid(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION fn_web_set_order_status(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION fn_web_mark_paid(UUID, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION fn_web_set_order_status(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION fn_web_group_key(TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION fn_web_slugify(TEXT) TO authenticated, service_role;

-- New web orders ring in the POS (realtime). Only this table: realtime egress stays small.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = current_schema() AND tablename = 'web_orders'
     ) THEN
    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I.web_orders', current_schema());
  END IF;
END $$;

-- Owner-view (read-only) logins can't change anything on these tables, same rule as 026's
-- restrictive policies (026 only covers tables that existed when it ran).
DO $$
DECLARE
  t TEXT;
  s TEXT := current_schema();
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'web_settings', 'web_product_groups', 'web_product_variants', 'web_media', 'web_collections',
    'web_collection_items', 'web_content_blocks', 'web_otp_codes', 'web_customer_sessions',
    'web_customer_addresses', 'web_back_in_stock', 'web_newsletter', 'web_affiliates', 'web_coupons',
    'web_checkout_additions', 'web_shipping_rates', 'gift_cards', 'gift_card_transactions',
    'web_orders', 'web_order_items', 'web_order_events', 'web_stock_reservations', 'web_reviews',
    'analytics_daily_product', 'analytics_daily_source', 'analytics_daily_page', 'analytics_daily_search',
    'analytics_live_sessions', 'analytics_meta_daily', 'analytics_social_posts',
    'analytics_search_console_daily', 'analytics_tracked_links'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS hl_viewer_no_insert ON %I.%I', s, t);
    EXECUTE format('DROP POLICY IF EXISTS hl_viewer_no_update ON %I.%I', s, t);
    EXECUTE format('DROP POLICY IF EXISTS hl_viewer_no_delete ON %I.%I', s, t);
    EXECUTE format('CREATE POLICY hl_viewer_no_insert ON %I.%I AS RESTRICTIVE FOR INSERT TO authenticated
                    WITH CHECK (NOT (SELECT device_auth.is_read_only_device()))', s, t);
    EXECUTE format('CREATE POLICY hl_viewer_no_update ON %I.%I AS RESTRICTIVE FOR UPDATE TO authenticated
                    USING (NOT (SELECT device_auth.is_read_only_device()))
                    WITH CHECK (NOT (SELECT device_auth.is_read_only_device()))', s, t);
    EXECUTE format('CREATE POLICY hl_viewer_no_delete ON %I.%I AS RESTRICTIVE FOR DELETE TO authenticated
                    USING (NOT (SELECT device_auth.is_read_only_device()))', s, t);
  END LOOP;
END $$;

-- Free expired payment holds every 5 minutes (live only; the sandbox never schedules anything).
-- Needs the pg_cron extension (Supabase: Database → Extensions). Without it the hold is still
-- released whenever the next order is placed (fn_web_place_order calls fn_web_release_expired).
DO $$
BEGIN
  IF current_schema() <> 'sandbox' THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_cron;
      PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'hl_web_release_expired';
      PERFORM cron.schedule(
        'hl_web_release_expired',
        '*/5 * * * *',
        format('SELECT %I.fn_web_release_expired()', current_schema())
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron not scheduled (%): enable the extension and re-run this block', SQLERRM;
    END;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
