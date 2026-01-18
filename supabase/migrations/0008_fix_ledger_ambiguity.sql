-- Migration 0008: Fix column ambiguity in ledger_statement_lines
-- Qualify all column references to avoid PL/pgSQL variable conflicts

CREATE OR REPLACE FUNCTION ledger_statement_lines(
  p_retailer_id UUID,
  p_period TEXT
)
RETURNS TABLE (
  product_id UUID,
  sku TEXT,
  name TEXT,
  delivered_in_period BIGINT,
  sold_in_period BIGINT,
  adjustments_in_period BIGINT,
  net_delta_in_period BIGINT,
  stock_end_period BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_my_retailer UUID;
  v_period_start TIMESTAMPTZ;
  v_period_end TIMESTAMPTZ;
BEGIN
  -- Guard: check authorization
  v_is_supplier := is_supplier();
  v_my_retailer := my_retailer_id();

  IF NOT v_is_supplier AND (v_my_retailer IS NULL OR v_my_retailer != p_retailer_id) THEN
    RAISE EXCEPTION 'Access denied: cannot access other retailer data';
  END IF;

  -- Parse period (YYYY-MM)
  v_period_start := (p_period || '-01')::DATE;
  v_period_end := (v_period_start + INTERVAL '1 month' - INTERVAL '1 second')::TIMESTAMPTZ;

  RETURN QUERY
  WITH
    products_list AS (
      SELECT DISTINCT sm.product_id AS pid, p.sku, p.name
      FROM stock_movements sm
      JOIN products p ON p.id = sm.product_id
      WHERE sm.retailer_id = p_retailer_id
    ),
    delivered AS (
      SELECT
        sm.product_id AS pid,
        SUM(sm.qty_delta)::BIGINT AS qty
      FROM stock_movements sm
      WHERE sm.retailer_id = p_retailer_id
        AND sm.movement_type = 'CONSIGNMENT_POSTED'
        AND sm.created_at >= v_period_start
        AND sm.created_at <= v_period_end
      GROUP BY sm.product_id
    ),
    sold AS (
      SELECT
        sm.product_id AS pid,
        ABS(SUM(sm.qty_delta))::BIGINT AS qty
      FROM stock_movements sm
      WHERE sm.retailer_id = p_retailer_id
        AND sm.movement_type = 'SALE'
        AND sm.created_at >= v_period_start
        AND sm.created_at <= v_period_end
      GROUP BY sm.product_id
    ),
    adjustments AS (
      SELECT
        sm.product_id AS pid,
        SUM(sm.qty_delta)::BIGINT AS qty
      FROM stock_movements sm
      WHERE sm.retailer_id = p_retailer_id
        AND sm.movement_type = 'ADJUSTMENT'
        AND sm.created_at >= v_period_start
        AND sm.created_at <= v_period_end
      GROUP BY sm.product_id
    ),
    net_delta AS (
      SELECT
        sm.product_id AS pid,
        SUM(sm.qty_delta)::BIGINT AS qty
      FROM stock_movements sm
      WHERE sm.retailer_id = p_retailer_id
        AND sm.created_at >= v_period_start
        AND sm.created_at <= v_period_end
      GROUP BY sm.product_id
    ),
    stock_end AS (
      SELECT
        sm.product_id AS pid,
        SUM(sm.qty_delta)::BIGINT AS qty
      FROM stock_movements sm
      WHERE sm.retailer_id = p_retailer_id
        AND sm.created_at <= v_period_end
      GROUP BY sm.product_id
    )
  SELECT
    pl.pid AS product_id,
    pl.sku,
    pl.name,
    COALESCE(d.qty, 0) AS delivered_in_period,
    COALESCE(s.qty, 0) AS sold_in_period,
    COALESCE(a.qty, 0) AS adjustments_in_period,
    COALESCE(nd.qty, 0) AS net_delta_in_period,
    COALESCE(se.qty, 0) AS stock_end_period
  FROM products_list pl
  LEFT JOIN delivered d ON d.pid = pl.pid
  LEFT JOIN sold s ON s.pid = pl.pid
  LEFT JOIN adjustments a ON a.pid = pl.pid
  LEFT JOIN net_delta nd ON nd.pid = pl.pid
  LEFT JOIN stock_end se ON se.pid = pl.pid
  ORDER BY pl.sku;
END;
$$;
