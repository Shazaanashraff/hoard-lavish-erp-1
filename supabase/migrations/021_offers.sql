-- Offers / promotions (Settings → Offers, applied at checkout by the cashier).
--
-- * `offers` is a small, admin-managed table mirrored locally (services/localOffers.ts)
--   so the POS can apply offers offline. Soft-deleted only — past sales keep a
--   snapshot of the rule in sales.applied_offers, so editing/deleting an offer
--   never rewrites history.
-- * Money: sales.discount keeps meaning "manual discounts" (item + bill).
--   Offer savings live in the new sales.offer_discount / sale_items.offer_discount
--   columns. sales.total_amount is still the amount actually paid, so every
--   existing revenue / profit / day-end total stays correct unchanged:
--     total_amount = subtotal − discount − offer_discount
-- * Also restores the sale_items variant snapshot columns (sku/size/color/barcode),
--   which migration 017's rewrite of fn_complete_sale accidentally stopped writing.

CREATE TABLE IF NOT EXISTS offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('BUY_X_GET_Y', 'PERCENT_OFF', 'FIXED_OFF', 'BUNDLE_PRICE', 'BUY_A_GET_B')),
  buy_qty INT NOT NULL DEFAULT 1 CHECK (buy_qty >= 1),
  get_qty INT NOT NULL DEFAULT 1 CHECK (get_qty >= 1),
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 100 CHECK (discount_pct > 0 AND discount_pct <= 100),
  amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  bundle_qty INT NOT NULL DEFAULT 2 CHECK (bundle_qty >= 2),
  bundle_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (bundle_price >= 0),
  -- TEXT, not UUID: product ids are whatever the products table / local cache uses.
  product_ids TEXT[] NOT NULL DEFAULT '{}',
  get_product_ids TEXT[] NOT NULL DEFAULT '{}',
  branch_ids TEXT[],                       -- NULL or empty = every branch
  start_date DATE NOT NULL,                -- inclusive, store-local calendar day
  end_date DATE NOT NULL,                  -- inclusive
  is_paused BOOLEAN NOT NULL DEFAULT false,
  priority INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_offers_dates ON offers(start_date, end_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_offers_updated_at ON offers(updated_at);

ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_offers" ON offers;
DROP POLICY IF EXISTS "anon_insert_offers" ON offers;
DROP POLICY IF EXISTS "anon_update_offers" ON offers;
-- No DELETE policy: offers are soft-deleted (deleted_at) like categories/brands.
CREATE POLICY "anon_select_offers" ON offers FOR SELECT TO anon USING (true);
CREATE POLICY "anon_insert_offers" ON offers FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "anon_update_offers" ON offers FOR UPDATE TO anon USING (true) WITH CHECK (true);

ALTER TABLE offers REPLICA IDENTITY FULL;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'offers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE offers;
  END IF;
END $$;

-- Sale-side columns
ALTER TABLE sales ADD COLUMN IF NOT EXISTS offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS applied_offers JSONB NOT NULL DEFAULT '[]'::jsonb;
-- Line TOTAL of offer savings on this line (not per unit — exact to the cent).
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS offer_id TEXT;

-- Exchange-side: per-unit offer adjustment applied to a returned / new line.
ALTER TABLE exchange_items ADD COLUMN IF NOT EXISTS unit_offer_discount NUMERIC(12,2) NOT NULL DEFAULT 0;

-- New fn_complete_sale signature (+ p_offer_discount, p_applied_offers).
-- Drop the 15-arg version first so PostgREST never sees two overloads.
DROP FUNCTION IF EXISTS fn_complete_sale(TEXT, TIMESTAMPTZ, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, payment_method, UUID, TEXT, UUID, TEXT, JSONB, NUMERIC, NUMERIC);

CREATE OR REPLACE FUNCTION fn_complete_sale(
  p_invoice_number TEXT,
  p_date TIMESTAMPTZ,
  p_subtotal NUMERIC,
  p_discount NUMERIC,
  p_tax NUMERIC,
  p_total_amount NUMERIC,
  p_total_cost NUMERIC,
  p_payment_method payment_method,
  p_customer_id UUID,
  p_customer_name TEXT,
  p_branch_id UUID,
  p_branch_name TEXT,
  p_items JSONB,
  p_cash_amount NUMERIC DEFAULT NULL,
  p_card_amount NUMERIC DEFAULT NULL,
  p_offer_discount NUMERIC DEFAULT 0,
  p_applied_offers JSONB DEFAULT '[]'::jsonb
) RETURNS UUID
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sale_id UUID;
  v_item JSONB;
BEGIN
  IF p_payment_method::text = 'Cash+Card' THEN
    IF COALESCE(p_cash_amount, 0) < 0 OR COALESCE(p_card_amount, 0) < 0 THEN
      RAISE EXCEPTION 'Cash/Card split amounts cannot be negative';
    END IF;

    IF ABS((COALESCE(p_cash_amount, 0) + COALESCE(p_card_amount, 0)) - COALESCE(p_total_amount, 0)) > 0.01 THEN
      RAISE EXCEPTION 'Cash/Card split total (cash + card) must equal total amount';
    END IF;
  END IF;

  IF COALESCE(p_offer_discount, 0) < 0 THEN
    RAISE EXCEPTION 'Offer discount cannot be negative';
  END IF;

  INSERT INTO sales (
    invoice_number, date, subtotal, discount, tax, total_amount, total_cost,
    payment_method, customer_id, customer_name, branch_id, branch_name,
    cash_amount, card_amount, offer_discount, applied_offers
  ) VALUES (
    p_invoice_number, p_date, p_subtotal, p_discount, p_tax, p_total_amount, p_total_cost,
    p_payment_method, p_customer_id, p_customer_name, p_branch_id, p_branch_name,
    CASE
      WHEN p_payment_method::text = 'Cash+Card' THEN COALESCE(p_cash_amount, 0)
      WHEN p_payment_method::text = 'Cash' THEN p_total_amount
      ELSE 0
    END,
    CASE
      WHEN p_payment_method::text = 'Cash+Card' THEN COALESCE(p_card_amount, 0)
      WHEN p_payment_method::text = 'Cash' THEN 0
      ELSE p_total_amount
    END,
    COALESCE(p_offer_discount, 0),
    COALESCE(p_applied_offers, '[]'::jsonb)
  ) RETURNING id INTO v_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO sale_items (
      sale_id, product_id, product_name, quantity, price, cost_price, discount,
      sku, size, color, barcode, barcode2, offer_discount, offer_id
    )
    VALUES (
      v_sale_id,
      (v_item->>'product_id')::UUID,
      v_item->>'product_name',
      (v_item->>'quantity')::INT,
      (v_item->>'price')::NUMERIC,
      (v_item->>'cost_price')::NUMERIC,
      COALESCE((v_item->>'discount')::NUMERIC, 0),
      NULLIF(v_item->>'sku', ''),
      NULLIF(v_item->>'size', ''),
      NULLIF(v_item->>'color', ''),
      NULLIF(v_item->>'barcode', ''),
      NULLIF(v_item->>'barcode2', ''),
      COALESCE((v_item->>'offer_discount')::NUMERIC, 0),
      NULLIF(v_item->>'offer_id', '')
    );

    UPDATE product_branch_stock
    SET quantity = GREATEST(0, quantity - (v_item->>'quantity')::INT)
    WHERE product_id = (v_item->>'product_id')::UUID
      AND branch_id = p_branch_id;

    INSERT INTO stock_movements (product_id, product_name, branch_id, branch_name, type, quantity, reason, date)
    VALUES (
      (v_item->>'product_id')::UUID,
      v_item->>'product_name',
      p_branch_id,
      p_branch_name,
      'OUT',
      (v_item->>'quantity')::INT,
      'Sale #' || p_invoice_number,
      p_date
    );
  END LOOP;

  IF p_customer_id IS NOT NULL THEN
    UPDATE customers
    SET total_spent = total_spent + p_total_amount,
        loyalty_points = loyalty_points + FLOOR(p_total_amount / 10)::INT
    WHERE id = p_customer_id;
  END IF;

  RETURN v_sale_id;
END;
$$ LANGUAGE plpgsql;

REVOKE ALL ON FUNCTION fn_complete_sale(TEXT, TIMESTAMPTZ, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, payment_method, UUID, TEXT, UUID, TEXT, JSONB, NUMERIC, NUMERIC, NUMERIC, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_complete_sale(TEXT, TIMESTAMPTZ, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, payment_method, UUID, TEXT, UUID, TEXT, JSONB, NUMERIC, NUMERIC, NUMERIC, JSONB) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
