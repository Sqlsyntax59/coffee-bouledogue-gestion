-- Migration: 0009_sales_reports_delete_policy
-- Permet aux retailers de supprimer leurs propres rapports de ventes
-- Date: 2026-01-18

-- ============================================================================
-- Politique DELETE pour sales_reports (retailer peut supprimer ses propres rapports)
-- ============================================================================

CREATE POLICY sales_reports_retailer_delete
  ON sales_reports FOR DELETE
  TO authenticated
  USING (
    NOT is_supplier()
    AND retailer_id = my_retailer_id()
  );

-- ============================================================================
-- Politique DELETE pour sales_report_items (via cascade ou explicit)
-- ============================================================================

CREATE POLICY sales_report_items_retailer_delete
  ON sales_report_items FOR DELETE
  TO authenticated
  USING (
    NOT is_supplier()
    AND EXISTS (
      SELECT 1 FROM sales_reports sr
      WHERE sr.id = sales_report_items.report_id
        AND sr.retailer_id = my_retailer_id()
    )
  );

-- ============================================================================
-- Politique DELETE pour stock_movements (permettre suppression des mvts liés aux ventes)
-- ============================================================================

CREATE POLICY stock_movements_retailer_delete_sales
  ON stock_movements FOR DELETE
  TO authenticated
  USING (
    NOT is_supplier()
    AND source_table = 'sales_reports'
    AND EXISTS (
      SELECT 1 FROM sales_reports sr
      WHERE sr.id = stock_movements.source_id
        AND sr.retailer_id = my_retailer_id()
    )
  );

-- ============================================================================
-- Politique DELETE pour supplier (full access)
-- ============================================================================

CREATE POLICY sales_reports_supplier_delete
  ON sales_reports FOR DELETE
  TO authenticated
  USING (is_supplier());

CREATE POLICY sales_report_items_supplier_delete
  ON sales_report_items FOR DELETE
  TO authenticated
  USING (is_supplier());

CREATE POLICY stock_movements_supplier_delete
  ON stock_movements FOR DELETE
  TO authenticated
  USING (is_supplier());
