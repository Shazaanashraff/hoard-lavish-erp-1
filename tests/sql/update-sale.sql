-- Checks for fn_update_sale (migration 027). Run against a throwaway Postgres that
-- has supabase/sandbox/bootstrap.sql loaded (never the live project):
--   psql -v ON_ERROR_STOP=1 -f tests/sql/update-sale.sql
-- Everything runs in one transaction and is rolled back at the end.
BEGIN;
SET LOCAL search_path = sandbox, extensions, public;

CREATE TEMP TABLE t_ids (k TEXT PRIMARY KEY, v UUID);

CREATE OR REPLACE FUNCTION pg_temp.ok(cond BOOLEAN, what TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF;
  RAISE NOTICE 'ok - %', what;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.stock(p UUID) RETURNS INT LANGUAGE sql AS $$
  SELECT quantity FROM sandbox.product_branch_stock WHERE product_id = p AND branch_id = 'b0000000-0000-0000-0000-000000000001'
$$;

DO $$
DECLARE
  gown UUID := 'bb000000-0000-0000-0000-000000000001';
  loafer UUID := 'bb000000-0000-0000-0000-000000000002';
  scarf UUID := 'bb000000-0000-0000-0000-000000000003';
  br UUID := 'b0000000-0000-0000-0000-000000000001';
  cust UUID; cust2 UUID; sale UUID; offer_sale UUID;
  g0 INT; l0 INT; s0 INT; err TEXT; r RECORD;
BEGIN
  SELECT id INTO cust FROM customers ORDER BY id LIMIT 1;
  SELECT id INTO cust2 FROM customers ORDER BY id OFFSET 1 LIMIT 1;
  UPDATE customers SET total_spent = 0, loyalty_points = 0 WHERE id IN (cust, cust2);
  g0 := pg_temp.stock(gown); l0 := pg_temp.stock(loafer); s0 := pg_temp.stock(scarf);

  -- A Card bill: 2 gowns (Rs 50 item discount each) + 1 loafer, Rs 100 bill discount.
  -- 2500 + 350 = 2850; discount 100 + 100 = 200; total 2650.
  sale := fn_complete_sale('TEST-EDIT-1', '2026-12-05T14:00:00', 2850, 200, 0, 2650, 1350, 'Card', cust, 'Test', br, 'Ethul Kotte',
    jsonb_build_array(
      jsonb_build_object('product_id', gown, 'product_name', 'Midnight Velvet Gown', 'quantity', 2, 'price', 1250, 'cost_price', 600, 'discount', 50),
      jsonb_build_object('product_id', loafer, 'product_name', 'Italian Leather Loafers', 'quantity', 1, 'price', 350, 'cost_price', 150, 'discount', 0)));
  PERFORM pg_temp.ok(pg_temp.stock(gown) = g0 - 2 AND pg_temp.stock(loafer) = l0 - 1, 'sale took stock out');

  -- Edit: 1 gown (discount 100 each), loafer removed, scarf x2 added, bill discount 30,
  -- paid Cash+Card. 1250 + 360 = 1610; discount 100 + 30 = 130; total 1480.
  PERFORM fn_update_sale(sale, 1610, 130, 0, 1480, 720, 'Cash+Card', cust, 'Test',
    jsonb_build_array(
      jsonb_build_object('product_id', gown, 'product_name', 'Midnight Velvet Gown', 'quantity', 1, 'price', 1250, 'cost_price', 600, 'discount', 100),
      jsonb_build_object('product_id', scarf, 'product_name', 'Silk Scarf', 'quantity', 2, 'price', 180, 'cost_price', 60, 'discount', 0)),
    1000, 480);

  SELECT * INTO r FROM sales WHERE id = sale;
  PERFORM pg_temp.ok(r.invoice_number = 'TEST-EDIT-1' AND r.date = '2026-12-05T14:00:00'::timestamptz, 'same invoice number and date');
  PERFORM pg_temp.ok(r.subtotal = 1610 AND r.discount = 130 AND r.total_amount = 1480 AND r.total_cost = 720, 'new totals saved');
  PERFORM pg_temp.ok(r.payment_method::text = 'Cash+Card' AND r.cash_amount = 1000 AND r.card_amount = 480, 'new payment method and split saved');
  PERFORM pg_temp.ok((SELECT count(*) FROM sales WHERE invoice_number = 'TEST-EDIT-1') = 1, 'no duplicate bill');
  PERFORM pg_temp.ok((SELECT string_agg(product_name || 'x' || quantity || '@' || discount::int, ',' ORDER BY product_name) FROM sale_items WHERE sale_id = sale)
                     = 'Midnight Velvet Gownx1@100,Silk Scarfx2@0', 'lines replaced with item discounts');
  PERFORM pg_temp.ok(pg_temp.stock(gown) = g0 - 1 AND pg_temp.stock(loafer) = l0 AND pg_temp.stock(scarf) = s0 - 2, 'stock moved by the net change only');
  PERFORM pg_temp.ok((SELECT count(*) FROM stock_movements WHERE reason = 'Sale Edit #TEST-EDIT-1') = 3, 'one stock movement per changed product');
  PERFORM pg_temp.ok((SELECT total_spent FROM customers WHERE id = cust) = 1480
                     AND (SELECT loyalty_points FROM customers WHERE id = cust) = 148, 'loyalty follows the new total');

  -- Payment method only, to COD; and the customer moved to another person.
  PERFORM fn_update_sale(sale, 1610, 130, 0, 1480, 720, 'COD', cust2, 'Other',
    (SELECT jsonb_agg(jsonb_build_object('product_id', product_id, 'product_name', product_name, 'quantity', quantity, 'price', price, 'cost_price', cost_price, 'discount', discount)) FROM sale_items WHERE sale_id = sale));
  SELECT * INTO r FROM sales WHERE id = sale;
  PERFORM pg_temp.ok(r.payment_method::text = 'COD' AND r.cash_amount = 0 AND r.card_amount = 1480, 'switched to COD');
  PERFORM pg_temp.ok((SELECT total_spent FROM customers WHERE id = cust) = 0 AND (SELECT total_spent FROM customers WHERE id = cust2) = 1480, 'loyalty moved to the new customer');
  PERFORM pg_temp.ok(pg_temp.stock(gown) = g0 - 1 AND pg_temp.stock(scarf) = s0 - 2, 'payment-only edit leaves stock alone');

  -- Totals that don't add up are refused.
  BEGIN
    PERFORM fn_update_sale(sale, 1610, 130, 0, 1500, 720, 'Cash', cust2, 'Other', '[{"product_id":"bb000000-0000-0000-0000-000000000001","product_name":"x","quantity":1,"price":1250,"cost_price":600}]'::jsonb);
    err := 'none';
  EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  PERFORM pg_temp.ok(err LIKE 'Total does not match%', 'wrong total refused');

  -- Offer bill: 3 scarves, offer 180 off. Lines can't change; discount and method can.
  offer_sale := fn_complete_sale('TEST-EDIT-2', '2026-12-06T11:00:00', 540, 0, 0, 360, 180, 'Cash', NULL, NULL, br, 'Ethul Kotte',
    '[{"product_id":"bb000000-0000-0000-0000-000000000003","product_name":"Silk Scarf","quantity":3,"price":180,"cost_price":60,"offer_discount":180,"offer_id":"o1"}]'::jsonb,
    NULL, NULL, 180, '[{"offerId":"o1","name":"Buy 2 get 1","discount":180}]'::jsonb);
  BEGIN
    PERFORM fn_update_sale(offer_sale, 360, 0, 0, 180, 120, 'Cash', NULL, NULL,
      '[{"product_id":"bb000000-0000-0000-0000-000000000003","product_name":"Silk Scarf","quantity":2,"price":180,"cost_price":60,"offer_discount":180,"offer_id":"o1"}]'::jsonb);
    err := 'none';
  EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  PERFORM pg_temp.ok(err LIKE 'This bill used an offer%', 'offer bill: item change refused');
  PERFORM fn_update_sale(offer_sale, 540, 60, 0, 300, 180, 'Card', NULL, NULL,
    '[{"product_id":"bb000000-0000-0000-0000-000000000003","product_name":"Silk Scarf","quantity":3,"price":180,"cost_price":60,"offer_discount":180,"offer_id":"o1"}]'::jsonb);
  SELECT * INTO r FROM sales WHERE id = offer_sale;
  PERFORM pg_temp.ok(r.offer_discount = 180 AND r.discount = 60 AND r.total_amount = 300 AND r.payment_method::text = 'Card'
                     AND r.applied_offers <> '[]'::jsonb, 'offer bill: discount and method changed, offer kept');

  -- A bill with a return against it can't be edited.
  INSERT INTO exchanges (exchange_number, date, original_sale_id, original_invoice_number, returned_total, new_total, difference, payment_method, branch_id, branch_name)
  VALUES ('EX-TEST', now(), offer_sale, 'TEST-EDIT-2', 100, 0, -100, 'Cash', br, 'Ethul Kotte');
  BEGIN
    PERFORM fn_update_sale(offer_sale, 540, 0, 0, 360, 180, 'Card', NULL, NULL,
      '[{"product_id":"bb000000-0000-0000-0000-000000000003","product_name":"Silk Scarf","quantity":3,"price":180,"cost_price":60,"offer_discount":180,"offer_id":"o1"}]'::jsonb);
    err := 'none';
  EXCEPTION WHEN OTHERS THEN err := SQLERRM; END;
  PERFORM pg_temp.ok(err LIKE 'This bill has a return or exchange%', 'bill with a return refused');

  RAISE NOTICE 'ALL fn_update_sale CHECKS PASSED';
END $$;

ROLLBACK;
