-- Migration 0015: Fix orphan RLS policies from partial 0011 application
-- 0011 failed midway during db push, leaving old 0009 policies active alongside new 0014 ones.
-- PostgreSQL OR-combines permissive policies, so old retailer DELETE policies still grant access.
-- This migration drops all orphaned policies and ensures only the correct ones exist.
-- Date: 2026-02-19

-- ============================================================================
-- 1) Drop orphan policies from 0009 on sales_reports
-- ============================================================================
DROP POLICY IF EXISTS sales_reports_retailer_delete ON sales_reports;
DROP POLICY IF EXISTS sales_reports_supplier_delete ON sales_reports;
DROP POLICY IF EXISTS sales_report_items_retailer_delete ON sales_report_items;
DROP POLICY IF EXISTS sales_report_items_supplier_delete ON sales_report_items;

-- ============================================================================
-- 2) Drop orphan policies from 0009 on stock_movements
-- ============================================================================
DROP POLICY IF EXISTS stock_movements_retailer_delete_sales ON stock_movements;
DROP POLICY IF EXISTS stock_movements_supplier_delete ON stock_movements;

-- ============================================================================
-- 3) Drop orphan policies from 0007 (pre-0011 names)
-- ============================================================================
DROP POLICY IF EXISTS stock_movements_supplier_select ON stock_movements;
DROP POLICY IF EXISTS stock_movements_supplier_insert ON stock_movements;
DROP POLICY IF EXISTS stock_movements_retailer_select ON stock_movements;
DROP POLICY IF EXISTS sales_reports_supplier_select ON sales_reports;
DROP POLICY IF EXISTS sales_reports_supplier_insert ON sales_reports;
DROP POLICY IF EXISTS sales_reports_retailer_select ON sales_reports;
DROP POLICY IF EXISTS sales_report_items_supplier_select ON sales_report_items;
DROP POLICY IF EXISTS sales_report_items_retailer_select ON sales_report_items;

-- ============================================================================
-- 4) Ensure correct consolidated policies exist (idempotent CREATE OR skip)
--    These should already exist from 0011/0014, but recreate if missing.
-- ============================================================================

-- STOCK_MOVEMENTS
DROP POLICY IF EXISTS stock_movements_select ON stock_movements;
CREATE POLICY stock_movements_select
  ON stock_movements FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

DROP POLICY IF EXISTS stock_movements_insert ON stock_movements;
CREATE POLICY stock_movements_insert
  ON stock_movements FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

DROP POLICY IF EXISTS stock_movements_delete ON stock_movements;
CREATE POLICY stock_movements_delete
  ON stock_movements FOR DELETE
  TO authenticated
  USING (is_supplier());

-- SALES_REPORTS
DROP POLICY IF EXISTS sales_reports_select ON sales_reports;
CREATE POLICY sales_reports_select
  ON sales_reports FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

DROP POLICY IF EXISTS sales_reports_insert ON sales_reports;
CREATE POLICY sales_reports_insert
  ON sales_reports FOR INSERT
  TO authenticated
  WITH CHECK (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

DROP POLICY IF EXISTS sales_reports_delete ON sales_reports;
CREATE POLICY sales_reports_delete
  ON sales_reports FOR DELETE
  TO authenticated
  USING (is_supplier());

-- SALES_REPORT_ITEMS
DROP POLICY IF EXISTS sales_report_items_select ON sales_report_items;
CREATE POLICY sales_report_items_select
  ON sales_report_items FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM sales_reports sr
      WHERE sr.id = sales_report_items.report_id
        AND sr.retailer_id = my_retailer_id()
    )
  );

DROP POLICY IF EXISTS sales_report_items_delete ON sales_report_items;
CREATE POLICY sales_report_items_delete
  ON sales_report_items FOR DELETE
  TO authenticated
  USING (is_supplier());
