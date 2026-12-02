-- Extra sandbox-only test data, appended to bootstrap.sql after the migrations
-- (migration 001 already seeds 2 branches, 3 users — Admin PIN 1234 — and 6 products).
-- Runs with search_path = sandbox. Must never mention the public schema.

-- Offer test catalogue: one pant in two sizes, and a belt for Buy A Get B.
INSERT INTO products (id, name, category, brand, price, cost_price, min_stock_level, sku, description, color, size, barcode) VALUES
  ('cc000000-0000-0000-0000-000000000032', 'Slim Denim Pant — Blue / 32', 'Clothing', 'Hoard Lavish', 5000.00, 1500.00, 2, 'PANT-32', 'Sandbox test pant', 'Blue', '32', 'SBX-PANT-32'),
  ('cc000000-0000-0000-0000-000000000034', 'Slim Denim Pant — Blue / 34', 'Clothing', 'Hoard Lavish', 5000.00, 1500.00, 2, 'PANT-34', 'Sandbox test pant', 'Blue', '34', 'SBX-PANT-34'),
  ('cc000000-0000-0000-0000-0000000000be', 'Leather Belt', 'Accessories', 'Hoard Lavish', 1500.00, 400.00, 2, 'BELT-01', 'Sandbox test belt', 'Brown', '', 'SBX-BELT-01');

INSERT INTO product_branch_stock (product_id, branch_id, quantity) VALUES
  ('cc000000-0000-0000-0000-000000000032', 'b0000000-0000-0000-0000-000000000001', 20),
  ('cc000000-0000-0000-0000-000000000034', 'b0000000-0000-0000-0000-000000000001', 20),
  ('cc000000-0000-0000-0000-0000000000be', 'b0000000-0000-0000-0000-000000000001', 10),
  ('cc000000-0000-0000-0000-000000000032', 'b0000000-0000-0000-0000-000000000002', 5),
  ('cc000000-0000-0000-0000-000000000034', 'b0000000-0000-0000-0000-000000000002', 5),
  ('cc000000-0000-0000-0000-0000000000be', 'b0000000-0000-0000-0000-000000000002', 5);
