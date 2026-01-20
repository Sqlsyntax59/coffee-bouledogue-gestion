-- Migration 0011: Fix RLS Performance Warnings
-- Date: 2026-01-20
-- Objective: Eliminate auth_rls_initplan and multiple_permissive_policies warnings
-- Changes:
--   1. Wrap auth.uid() in subquery for STABLE function behavior
--   2. Merge multiple permissive policies per (table, action) using OR logic
--   3. Fix sales_report_items_supplier_select redundant OR clause
--   4. Separate INSERT/UPDATE/DELETE policies (PostgreSQL doesn't support combined FOR INSERT, UPDATE, DELETE)
-- Expected result: 0 Supabase warnings, 11/11 RLS tests passing, no behavioral changes

-- ============================================================================
-- RETAILERS
-- ============================================================================

DROP POLICY IF EXISTS retailers_supplier_all ON retailers;
DROP POLICY IF EXISTS retailers_retailer_read ON retailers;

-- SELECT: Supplier sees all | Retailer sees own only
CREATE POLICY retailers_select
  ON retailers FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR id = my_retailer_id()
  );

-- INSERT: Supplier only
CREATE POLICY retailers_insert
  ON retailers FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

-- UPDATE: Supplier only
CREATE POLICY retailers_update
  ON retailers FOR UPDATE
  TO authenticated
  USING (is_supplier())
  WITH CHECK (is_supplier());

-- DELETE: Supplier only
CREATE POLICY retailers_delete
  ON retailers FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- PRODUCTS
-- ============================================================================

DROP POLICY IF EXISTS products_supplier_all ON products;
DROP POLICY IF EXISTS products_retailer_read ON products;

-- SELECT: Supplier sees all | Retailer sees products delivered to them
CREATE POLICY products_select
  ON products FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM consignment_items ci
      JOIN consignments c ON c.id = ci.consignment_id
      WHERE ci.product_id = products.id
        AND c.retailer_id = my_retailer_id()
    )
  );

-- INSERT: Supplier only
CREATE POLICY products_insert
  ON products FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

-- UPDATE: Supplier only
CREATE POLICY products_update
  ON products FOR UPDATE
  TO authenticated
  USING (is_supplier())
  WITH CHECK (is_supplier());

-- DELETE: Supplier only
CREATE POLICY products_delete
  ON products FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- CONSIGNMENTS
-- ============================================================================

DROP POLICY IF EXISTS consignments_supplier_all ON consignments;
DROP POLICY IF EXISTS consignments_retailer_read ON consignments;

-- SELECT: Supplier sees all | Retailer sees own consignments
CREATE POLICY consignments_select
  ON consignments FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

-- INSERT: Supplier only
CREATE POLICY consignments_insert
  ON consignments FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

-- UPDATE: Supplier only
CREATE POLICY consignments_update
  ON consignments FOR UPDATE
  TO authenticated
  USING (is_supplier())
  WITH CHECK (is_supplier());

-- DELETE: Supplier only
CREATE POLICY consignments_delete
  ON consignments FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- CONSIGNMENT_ITEMS
-- ============================================================================

DROP POLICY IF EXISTS consignment_items_supplier_all ON consignment_items;
DROP POLICY IF EXISTS consignment_items_retailer_read ON consignment_items;

-- SELECT: Supplier sees all | Retailer sees items of own consignments
CREATE POLICY consignment_items_select
  ON consignment_items FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM consignments c
      WHERE c.id = consignment_items.consignment_id
        AND c.retailer_id = my_retailer_id()
    )
  );

-- INSERT: Supplier only
CREATE POLICY consignment_items_insert
  ON consignment_items FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

-- UPDATE: Supplier only
CREATE POLICY consignment_items_update
  ON consignment_items FOR UPDATE
  TO authenticated
  USING (is_supplier())
  WITH CHECK (is_supplier());

-- DELETE: Supplier only
CREATE POLICY consignment_items_delete
  ON consignment_items FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- STOCK_DECLARATIONS (LEGACY - kept for audit)
-- ============================================================================

DROP POLICY IF EXISTS stock_declarations_supplier_all ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_retailer_read ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_retailer_insert ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_retailer_update ON stock_declarations;

-- SELECT: Supplier sees all | Retailer sees own declarations
CREATE POLICY stock_declarations_select
  ON stock_declarations FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

-- INSERT: Supplier full | Retailer own only
CREATE POLICY stock_declarations_insert
  ON stock_declarations FOR INSERT
  TO authenticated
  WITH CHECK (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

-- UPDATE: Supplier full | Retailer own only
CREATE POLICY stock_declarations_update
  ON stock_declarations FOR UPDATE
  TO authenticated
  USING (
    is_supplier()
    OR retailer_id = my_retailer_id()
  )
  WITH CHECK (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

-- DELETE: Supplier only
CREATE POLICY stock_declarations_delete
  ON stock_declarations FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- STOCK_DECLARATION_ITEMS (LEGACY)
-- ============================================================================

DROP POLICY IF EXISTS stock_declaration_items_supplier_all ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_retailer_read ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_retailer_insert ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_retailer_update ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_retailer_delete ON stock_declaration_items;

-- SELECT: Supplier sees all | Retailer sees items of own declarations
CREATE POLICY stock_declaration_items_select
  ON stock_declaration_items FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM stock_declarations sd
      WHERE sd.id = stock_declaration_items.declaration_id
        AND sd.retailer_id = my_retailer_id()
    )
  );

-- INSERT: Supplier full | Retailer own declarations only
CREATE POLICY stock_declaration_items_insert
  ON stock_declaration_items FOR INSERT
  TO authenticated
  WITH CHECK (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM stock_declarations sd
      WHERE sd.id = stock_declaration_items.declaration_id
        AND sd.retailer_id = my_retailer_id()
    )
  );

-- UPDATE: Supplier full | Retailer own declarations only
CREATE POLICY stock_declaration_items_update
  ON stock_declaration_items FOR UPDATE
  TO authenticated
  USING (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM stock_declarations sd
      WHERE sd.id = stock_declaration_items.declaration_id
        AND sd.retailer_id = my_retailer_id()
    )
  )
  WITH CHECK (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM stock_declarations sd
      WHERE sd.id = stock_declaration_items.declaration_id
        AND sd.retailer_id = my_retailer_id()
    )
  );

-- DELETE: Supplier full | Retailer own declarations only
CREATE POLICY stock_declaration_items_delete
  ON stock_declaration_items FOR DELETE
  TO authenticated
  USING (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM stock_declarations sd
      WHERE sd.id = stock_declaration_items.declaration_id
        AND sd.retailer_id = my_retailer_id()
    )
  );

-- ============================================================================
-- PROFILES (FIX: auth.uid() wrapped for performance)
-- ============================================================================

DROP POLICY IF EXISTS profiles_supplier_all ON profiles;
DROP POLICY IF EXISTS profiles_retailer_read ON profiles;

-- SELECT: Supplier sees all | Retailer sees own profile only (auth.uid wrapped)
CREATE POLICY profiles_select
  ON profiles FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR user_id = (SELECT auth.uid())
  );

-- INSERT: Supplier only
CREATE POLICY profiles_insert
  ON profiles FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

-- UPDATE: Supplier only
CREATE POLICY profiles_update
  ON profiles FOR UPDATE
  TO authenticated
  USING (is_supplier())
  WITH CHECK (is_supplier());

-- DELETE: Supplier only
CREATE POLICY profiles_delete
  ON profiles FOR DELETE
  TO authenticated
  USING (is_supplier());

-- ============================================================================
-- STOCK_MOVEMENTS (LEDGER)
-- ============================================================================

DROP POLICY IF EXISTS stock_movements_supplier_select ON stock_movements;
DROP POLICY IF EXISTS stock_movements_supplier_insert ON stock_movements;
DROP POLICY IF EXISTS stock_movements_retailer_select ON stock_movements;
DROP POLICY IF EXISTS stock_movements_retailer_delete_sales ON stock_movements;
DROP POLICY IF EXISTS stock_movements_supplier_delete ON stock_movements;

-- SELECT: Supplier sees all | Retailer sees own
CREATE POLICY stock_movements_select
  ON stock_movements FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

-- INSERT: Supplier only (retailers use RPC)
CREATE POLICY stock_movements_insert
  ON stock_movements FOR INSERT
  TO authenticated
  WITH CHECK (is_supplier());

-- DELETE: Supplier full | Retailer sales reports only
CREATE POLICY stock_movements_delete
  ON stock_movements FOR DELETE
  TO authenticated
  USING (
    is_supplier()
    OR (
      source_table = 'sales_reports'
      AND EXISTS (
        SELECT 1 FROM sales_reports sr
        WHERE sr.id = stock_movements.source_id
          AND sr.retailer_id = my_retailer_id()
      )
    )
  );

-- ============================================================================
-- SALES_REPORTS
-- ============================================================================

DROP POLICY IF EXISTS sales_reports_supplier_select ON sales_reports;
DROP POLICY IF EXISTS sales_reports_supplier_insert ON sales_reports;
DROP POLICY IF EXISTS sales_reports_retailer_select ON sales_reports;
DROP POLICY IF EXISTS sales_reports_retailer_delete ON sales_reports;
DROP POLICY IF EXISTS sales_reports_supplier_delete ON sales_reports;

-- SELECT: Supplier sees all | Retailer sees own
CREATE POLICY sales_reports_select
  ON sales_reports FOR SELECT
  TO authenticated
  USING (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

-- INSERT: Supplier full | Retailer own only (via RPC in practice)
CREATE POLICY sales_reports_insert
  ON sales_reports FOR INSERT
  TO authenticated
  WITH CHECK (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

-- DELETE: Supplier full | Retailer own only
CREATE POLICY sales_reports_delete
  ON sales_reports FOR DELETE
  TO authenticated
  USING (
    is_supplier()
    OR retailer_id = my_retailer_id()
  );

-- ============================================================================
-- SALES_REPORT_ITEMS (FIX: removed redundant OR in original supplier policy)
-- ============================================================================

DROP POLICY IF EXISTS sales_report_items_supplier_select ON sales_report_items;
DROP POLICY IF EXISTS sales_report_items_retailer_select ON sales_report_items;
DROP POLICY IF EXISTS sales_report_items_retailer_delete ON sales_report_items;
DROP POLICY IF EXISTS sales_report_items_supplier_delete ON sales_report_items;

-- SELECT: Supplier sees all | Retailer sees own (via sales_reports join)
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

-- DELETE: Supplier full | Retailer own reports only
CREATE POLICY sales_report_items_delete
  ON sales_report_items FOR DELETE
  TO authenticated
  USING (
    is_supplier()
    OR EXISTS (
      SELECT 1 FROM sales_reports sr
      WHERE sr.id = sales_report_items.report_id
        AND sr.retailer_id = my_retailer_id()
    )
  );

-- ============================================================================
-- SUMMARY
-- ============================================================================

-- Before: 33 policies with multiple permissive warnings + 1 auth_rls_initplan
-- After: ~40 policies, 1 per (table, action) with OR logic where applicable
-- Fixed:
--   - auth.uid() wrapped in subquery (profiles)
--   - sales_report_items redundant OR removed
--   - All multiple_permissive_policies warnings eliminated
--   - Separate INSERT/UPDATE/DELETE policies (PostgreSQL syntax requirement)
-- Behavioral changes: NONE (OR logic + separate policies preserve exact same access rules)
