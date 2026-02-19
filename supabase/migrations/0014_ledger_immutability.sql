-- Migration 0014: Ledger Immutability
-- 1. Remove retailer DELETE on stock_movements (only supplier or RPC)
-- 2. Create atomic delete_sales_report / delete_my_sales_report RPCs
-- Date: 2026-02-19

-- ============================================================================
-- 1) Replace stock_movements DELETE policy: supplier-only via RLS
--    Retailers must use delete_my_sales_report RPC instead
-- ============================================================================
DROP POLICY IF EXISTS stock_movements_delete ON stock_movements;

CREATE POLICY stock_movements_delete
  ON stock_movements FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- 2) Remove retailer direct DELETE on sales_reports — force RPC usage
-- ============================================================================
DROP POLICY IF EXISTS sales_reports_delete ON sales_reports;

CREATE POLICY sales_reports_delete
  ON sales_reports FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- 3) Remove retailer direct DELETE on sales_report_items — force RPC usage
-- ============================================================================
DROP POLICY IF EXISTS sales_report_items_delete ON sales_report_items;

CREATE POLICY sales_report_items_delete
  ON sales_report_items FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- 4) RPC: delete_my_sales_report (retailer deletes own report atomically)
--    Deletes: stock_movements + sales_report_items + sales_report
--    All-or-nothing within single transaction
-- ============================================================================
CREATE OR REPLACE FUNCTION delete_my_sales_report(p_report_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_my_retailer UUID;
  v_report_retailer UUID;
BEGIN
  v_is_supplier := is_supplier();
  v_my_retailer := my_retailer_id();

  -- Fetch and verify ownership
  SELECT retailer_id INTO v_report_retailer
  FROM sales_reports
  WHERE id = p_report_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales report not found: %', p_report_id;
  END IF;

  -- Retailer can only delete own reports
  IF NOT v_is_supplier AND (v_my_retailer IS NULL OR v_my_retailer != v_report_retailer) THEN
    RAISE EXCEPTION 'Access denied: cannot delete sales report for other retailer';
  END IF;

  -- Advisory lock to prevent concurrent stock modifications
  PERFORM pg_advisory_xact_lock(hashtext(v_report_retailer::text));

  -- 1. Delete stock_movements linked to this report
  DELETE FROM stock_movements
  WHERE source_table = 'sales_reports' AND source_id = p_report_id;

  -- 2. Delete sales_report_items (also handled by CASCADE, but explicit for clarity)
  DELETE FROM sales_report_items
  WHERE report_id = p_report_id;

  -- 3. Delete the sales_report
  DELETE FROM sales_reports
  WHERE id = p_report_id;
END;
$$;

-- ============================================================================
-- 5) RPC: delete_sales_report (supplier deletes any report atomically)
-- ============================================================================
CREATE OR REPLACE FUNCTION delete_sales_report(p_report_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_report_retailer UUID;
BEGIN
  v_is_supplier := is_supplier();

  IF NOT v_is_supplier THEN
    RAISE EXCEPTION 'Access denied: only supplier can use delete_sales_report';
  END IF;

  -- Fetch report retailer for advisory lock
  SELECT retailer_id INTO v_report_retailer
  FROM sales_reports
  WHERE id = p_report_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales report not found: %', p_report_id;
  END IF;

  -- Advisory lock to prevent concurrent stock modifications
  PERFORM pg_advisory_xact_lock(hashtext(v_report_retailer::text));

  -- 1. Delete stock_movements linked to this report
  DELETE FROM stock_movements
  WHERE source_table = 'sales_reports' AND source_id = p_report_id;

  -- 2. Delete sales_report_items
  DELETE FROM sales_report_items
  WHERE report_id = p_report_id;

  -- 3. Delete the sales_report
  DELETE FROM sales_reports
  WHERE id = p_report_id;
END;
$$;

-- ============================================================================
-- 6) Grant execute to authenticated
-- ============================================================================
GRANT EXECUTE ON FUNCTION delete_my_sales_report(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION delete_sales_report(UUID) TO authenticated;
