-- Migration: 0010_fix_search_path
-- Corrige les warnings Supabase: ajoute SET search_path = public aux fonctions
-- Date: 2026-01-18

-- ============================================================================
-- is_supplier() avec search_path fixe
-- ============================================================================

CREATE OR REPLACE FUNCTION is_supplier()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM profiles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;

-- ============================================================================
-- my_retailer_id() avec search_path fixe
-- ============================================================================

CREATE OR REPLACE FUNCTION my_retailer_id()
RETURNS UUID
LANGUAGE SQL
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
  SELECT retailer_id
  FROM profiles
  WHERE user_id = auth.uid()
    AND role = 'retailer'
  LIMIT 1;
$$;

-- ============================================================================
-- statement_lines() avec search_path fixe
-- ============================================================================

CREATE OR REPLACE FUNCTION statement_lines(
  p_retailer_id UUID,
  p_period TEXT
)
RETURNS TABLE (
  product_id UUID,
  sku TEXT,
  name TEXT,
  delivered_until_period_end BIGINT,
  on_hand_end_period INTEGER,
  sold_estimate BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_my_retailer UUID;
BEGIN
  -- GUARD: vérification autorisation
  v_is_supplier := is_supplier();
  v_my_retailer := my_retailer_id();

  IF NOT v_is_supplier AND (v_my_retailer IS NULL OR v_my_retailer != p_retailer_id) THEN
    RAISE EXCEPTION 'Access denied: cannot access other retailer data';
  END IF;

  -- Requête principale
  RETURN QUERY
  WITH
    period_end AS (
      SELECT (
        (p_period || '-01')::DATE
        + INTERVAL '1 month'
        - INTERVAL '1 day'
      )::DATE AS end_date
    ),
    delivered AS (
      SELECT
        ci.product_id,
        SUM(ci.qty_delivered)::BIGINT AS total_delivered
      FROM consignment_items ci
      JOIN consignments c ON c.id = ci.consignment_id
      CROSS JOIN period_end
      WHERE c.retailer_id = p_retailer_id
        AND c.delivered_at <= period_end.end_date
      GROUP BY ci.product_id
    ),
    declared AS (
      SELECT
        sdi.product_id,
        sdi.qty_on_hand
      FROM stock_declaration_items sdi
      JOIN stock_declarations sd ON sd.id = sdi.declaration_id
      WHERE sd.retailer_id = p_retailer_id
        AND sd.period = p_period
    )
  SELECT
    p.id AS product_id,
    p.sku,
    p.name,
    COALESCE(d.total_delivered, 0) AS delivered_until_period_end,
    COALESCE(dc.qty_on_hand, 0) AS on_hand_end_period,
    COALESCE(d.total_delivered, 0) - COALESCE(dc.qty_on_hand, 0) AS sold_estimate
  FROM products p
  LEFT JOIN delivered d ON d.product_id = p.id
  LEFT JOIN declared dc ON dc.product_id = p.id
  WHERE d.total_delivered IS NOT NULL
  ORDER BY p.sku;
END;
$$;
