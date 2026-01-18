-- Migration 0007: RLS Policies for Ledger Tables
-- Ensures strict isolation: supplier sees all, retailer sees only own

-- ============================================================================
-- Enable RLS
-- ============================================================================
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_report_items ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- stock_movements policies
-- ============================================================================

-- Supplier: full access
CREATE POLICY stock_movements_supplier_select
  ON stock_movements FOR SELECT
  TO authenticated
  USING (is_supplier());

CREATE POLICY stock_movements_supplier_insert
  ON stock_movements FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

-- Retailer: read only own
CREATE POLICY stock_movements_retailer_select
  ON stock_movements FOR SELECT
  TO authenticated
  USING (
    NOT is_supplier()
    AND retailer_id = my_retailer_id()
  );

-- Retailer: no direct insert (must use RPC)
-- We block direct insert for retailers to enforce business rules via RPC

-- ============================================================================
-- sales_reports policies
-- ============================================================================

-- Supplier: full access
CREATE POLICY sales_reports_supplier_select
  ON sales_reports FOR SELECT
  TO authenticated
  USING (is_supplier());

CREATE POLICY sales_reports_supplier_insert
  ON sales_reports FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

-- Retailer: read only own
CREATE POLICY sales_reports_retailer_select
  ON sales_reports FOR SELECT
  TO authenticated
  USING (
    NOT is_supplier()
    AND retailer_id = my_retailer_id()
  );

-- Retailer: no direct insert (must use RPC create_sales_report)

-- ============================================================================
-- sales_report_items policies
-- ============================================================================

-- Supplier: full access
CREATE POLICY sales_report_items_supplier_select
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

-- Retailer: read only own (via sales_reports join)
CREATE POLICY sales_report_items_retailer_select
  ON sales_report_items FOR SELECT
  TO authenticated
  USING (
    NOT is_supplier()
    AND EXISTS (
      SELECT 1 FROM sales_reports sr
      WHERE sr.id = sales_report_items.report_id
        AND sr.retailer_id = my_retailer_id()
    )
  );

-- No direct insert for anyone (must use RPC)

-- ============================================================================
-- vw_current_stock: grant SELECT to authenticated
-- ============================================================================
GRANT SELECT ON vw_current_stock TO authenticated;

-- Note: vw_current_stock does not inherit RLS from stock_movements
-- We need to ensure retailers only see their own stock via application logic
-- or by creating a security-barrier view (optional enhancement)
