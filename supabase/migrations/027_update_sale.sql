-- 027_update_sale.sql
-- A real "edit bill" path (fixes POS-02 / DASH-01).
--
-- Before this, the Dashboard's Edit re-sent the bill through fn_complete_sale,
-- which only INSERTs. The invoice number is UNIQUE, so the server refused every
-- edit while the till showed it as saved: reports, accounting, the owner app and
-- the day end report never saw the change.
--
-- fn_update_sale changes the bill in place, in one transaction:
--   * keeps the bill's id, invoice number, date, branch and offer snapshot, so the
--     bill stays in the day and month it was sold in;
--   * replaces its lines, moving stock only by the net change per product;
--   * sets the new subtotal / discount / total / cost / payment method (and the
--     Cash+Card split), customer;
--   * moves loyalty from the old total to the new one.
-- A bill that has a return or exchange against it can't be edited (the exchange
-- already holds a copy of its lines). A bill that used an offer can change its
-- discount and payment method, but not its lines (the offer price depends on them).
--
-- Every statement is idempotent.

DROP FUNCTION IF EXISTS fn_update_sale(UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, payment_method, UUID, TEXT, JSONB, NUMERIC, NUMERIC);

CREATE OR REPLACE FUNCTION fn_update_sale(
  p_sale_id UUID,
  p_subtotal NUMERIC,
  p_discount NUMERIC,
  p_tax NUMERIC,
  p_total_amount NUMERIC,
  p_total_cost NUMERIC,
  p_payment_method payment_method,
  p_customer_id UUID,
  p_customer_name TEXT,
  p_items JSONB,
  p_cash_amount NUMERIC DEFAULT NULL,
  p_card_amount NUMERIC DEFAULT NULL
) RETURNS UUID
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sale RECORD;
  v_item JSONB;
  v_delta RECORD;
  v_offer NUMERIC;
  v_old_lines TEXT;
  v_new_lines TEXT;
BEGIN
  SELECT id, invoice_number, branch_id, branch_name, customer_id, total_amount,
         COALESCE(offer_discount, 0) AS offer_discount
  INTO v_sale
  FROM sales
  WHERE id = p_sale_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill not found. It may have been voided.';
  END IF;

  IF EXISTS (SELECT 1 FROM exchanges WHERE original_sale_id = p_sale_id) THEN
    RAISE EXCEPTION 'This bill has a return or exchange, so it can''t be edited.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A bill needs at least one item.';
  END IF;

  IF COALESCE(p_discount, 0) < 0 OR COALESCE(p_total_amount, 0) < 0 THEN
    RAISE EXCEPTION 'Discount and total cannot be negative.';
  END IF;

  v_offer := v_sale.offer_discount;
  IF ABS((COALESCE(p_subtotal, 0) + COALESCE(p_tax, 0) - v_offer - COALESCE(p_discount, 0)) - COALESCE(p_total_amount, 0)) > 0.01 THEN
    RAISE EXCEPTION 'Total does not match subtotal less offers and discount.';
  END IF;

  IF p_payment_method::text = 'Cash+Card' THEN
    IF COALESCE(p_cash_amount, 0) < 0 OR COALESCE(p_card_amount, 0) < 0 THEN
      RAISE EXCEPTION 'Cash/Card split amounts cannot be negative';
    END IF;
    IF ABS((COALESCE(p_cash_amount, 0) + COALESCE(p_card_amount, 0)) - COALESCE(p_total_amount, 0)) > 0.01 THEN
      RAISE EXCEPTION 'Cash/Card split total (cash + card) must equal total amount';
    END IF;
  END IF;

  -- Offer bills: the lines (product + quantity) must stay as sold.
  IF v_offer > 0 THEN
    SELECT string_agg(k, ',' ORDER BY k) INTO v_old_lines
    FROM (SELECT COALESCE(product_id::text, product_name) || ':' || SUM(quantity) AS k
          FROM sale_items WHERE sale_id = p_sale_id
          GROUP BY COALESCE(product_id::text, product_name)) o;
    SELECT string_agg(k, ',' ORDER BY k) INTO v_new_lines
    FROM (SELECT COALESCE(NULLIF(e->>'product_id', ''), e->>'product_name') || ':' || SUM((e->>'quantity')::INT) AS k
          FROM jsonb_array_elements(p_items) e
          GROUP BY COALESCE(NULLIF(e->>'product_id', ''), e->>'product_name')) n;
    IF v_old_lines IS DISTINCT FROM v_new_lines THEN
      RAISE EXCEPTION 'This bill used an offer, so its items can''t be changed. Discount and payment method can.';
    END IF;
  END IF;

  -- Stock: move only the net change per product (old quantity back, new quantity out).
  FOR v_delta IN
    SELECT product_id, MAX(product_name) AS product_name, SUM(qty) AS delta
    FROM (
      SELECT product_id, product_name, quantity AS qty
      FROM sale_items WHERE sale_id = p_sale_id AND product_id IS NOT NULL
      UNION ALL
      SELECT (e->>'product_id')::UUID, e->>'product_name', -((e->>'quantity')::INT)
      FROM jsonb_array_elements(p_items) e
      WHERE NULLIF(e->>'product_id', '') IS NOT NULL
    ) x
    GROUP BY product_id
    HAVING SUM(qty) <> 0
  LOOP
    UPDATE product_branch_stock
    SET quantity = GREATEST(0, quantity + v_delta.delta)
    WHERE product_id = v_delta.product_id
      AND branch_id = v_sale.branch_id;

    INSERT INTO stock_movements (product_id, product_name, branch_id, branch_name, type, quantity, reason, date)
    VALUES (
      v_delta.product_id, v_delta.product_name, v_sale.branch_id, v_sale.branch_name,
      (CASE WHEN v_delta.delta > 0 THEN 'IN' ELSE 'OUT' END)::stock_movement_type,
      ABS(v_delta.delta),
      'Sale Edit #' || v_sale.invoice_number,
      now()
    );
  END LOOP;

  DELETE FROM sale_items WHERE sale_id = p_sale_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO sale_items (
      sale_id, product_id, product_name, quantity, price, cost_price, discount,
      sku, size, color, barcode, barcode2, offer_discount, offer_id
    )
    VALUES (
      p_sale_id,
      NULLIF(v_item->>'product_id', '')::UUID,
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
  END LOOP;

  -- Loyalty: take the old total off the old customer, add the new total to the new one.
  IF v_sale.customer_id IS NOT NULL AND v_sale.customer_id IS NOT DISTINCT FROM p_customer_id THEN
    UPDATE customers
    SET total_spent = GREATEST(0, total_spent - v_sale.total_amount + p_total_amount),
        loyalty_points = GREATEST(0, loyalty_points - FLOOR(v_sale.total_amount / 10)::INT + FLOOR(p_total_amount / 10)::INT)
    WHERE id = p_customer_id;
  ELSE
    IF v_sale.customer_id IS NOT NULL THEN
      UPDATE customers
      SET total_spent = GREATEST(0, total_spent - v_sale.total_amount),
          loyalty_points = GREATEST(0, loyalty_points - FLOOR(v_sale.total_amount / 10)::INT)
      WHERE id = v_sale.customer_id;
    END IF;
    IF p_customer_id IS NOT NULL THEN
      UPDATE customers
      SET total_spent = total_spent + p_total_amount,
          loyalty_points = loyalty_points + FLOOR(p_total_amount / 10)::INT
      WHERE id = p_customer_id;
    END IF;
  END IF;

  UPDATE sales SET
    subtotal = p_subtotal,
    discount = COALESCE(p_discount, 0),
    tax = COALESCE(p_tax, 0),
    total_amount = p_total_amount,
    total_cost = p_total_cost,
    payment_method = p_payment_method,
    customer_id = p_customer_id,
    customer_name = p_customer_name,
    cash_amount = CASE
      WHEN p_payment_method::text = 'Cash+Card' THEN COALESCE(p_cash_amount, 0)
      WHEN p_payment_method::text = 'Cash' THEN p_total_amount
      ELSE 0
    END,
    card_amount = CASE
      WHEN p_payment_method::text = 'Cash+Card' THEN COALESCE(p_card_amount, 0)
      WHEN p_payment_method::text = 'Cash' THEN 0
      ELSE p_total_amount
    END
  WHERE id = p_sale_id;

  RETURN p_sale_id;
END;
$$ LANGUAGE plpgsql;

REVOKE ALL ON FUNCTION fn_update_sale(UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, payment_method, UUID, TEXT, JSONB, NUMERIC, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_update_sale(UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, payment_method, UUID, TEXT, JSONB, NUMERIC, NUMERIC) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
