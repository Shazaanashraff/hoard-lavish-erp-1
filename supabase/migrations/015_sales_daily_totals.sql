-- p_branch_id is last: Postgres rejects a defaulted parameter before required ones
-- (42P13). Callers pass named args (services/db/sales.ts), so order doesn't matter to them.
CREATE OR REPLACE FUNCTION fn_sales_daily_totals(
  p_date_from DATE,
  p_date_to DATE,
  p_branch_id UUID DEFAULT NULL
)
RETURNS TABLE(
  date DATE,
  branch_id UUID,
  sum_amount NUMERIC,
  sum_cost NUMERIC,
  tx_count INTEGER
)
LANGUAGE sql
AS $$
  SELECT
    s.date::date AS date,
    s.branch_id,
    SUM(s.total_amount) AS sum_amount,
    SUM(s.total_cost) AS sum_cost,
    COUNT(*)::INTEGER AS tx_count
  FROM sales s
  WHERE s.date::date >= p_date_from
    AND s.date::date <= p_date_to
    AND (p_branch_id IS NULL OR s.branch_id = p_branch_id)
  GROUP BY s.date::date, s.branch_id
  ORDER BY s.date::date, s.branch_id;
$$;

NOTIFY pgrst, 'reload schema';
