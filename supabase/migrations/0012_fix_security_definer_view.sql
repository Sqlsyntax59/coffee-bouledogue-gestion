-- Migration 0012: Fix Security Definer View
-- Date: 2026-01-20
-- Objective: Fix vw_current_stock to use SECURITY INVOKER instead of SECURITY DEFINER
-- Issue: Supabase advisor reports ERROR "security_definer_view" for vw_current_stock
-- Root cause: Views don't inherit RLS from underlying tables by default
-- Solution: Recreate view with explicit SECURITY INVOKER to enforce RLS

-- ============================================================================
-- DROP AND RECREATE vw_current_stock WITH SECURITY INVOKER
-- ============================================================================

DROP VIEW IF EXISTS vw_current_stock;

-- Recreate view with SECURITY INVOKER to enforce RLS from stock_movements
CREATE VIEW vw_current_stock
WITH (security_invoker = true)
AS
SELECT
  retailer_id,
  product_id,
  SUM(qty_delta) AS qty_on_hand
FROM stock_movements
GROUP BY retailer_id, product_id;

-- Grant SELECT to authenticated users (RLS will filter rows per user)
GRANT SELECT ON vw_current_stock TO authenticated;

-- ============================================================================
-- EXPLANATION
-- ============================================================================

-- Before: vw_current_stock was created without explicit security properties
--         PostgreSQL defaults to SECURITY DEFINER for views in older versions
--         This bypasses RLS policies from stock_movements

-- After: vw_current_stock uses SECURITY INVOKER (security_invoker = true)
--        RLS policies from stock_movements are now enforced:
--        - Supplier sees all rows (via is_supplier())
--        - Retailer sees only their rows (via retailer_id = my_retailer_id())

-- Result: 0 security_definer_view errors, RLS properly enforced
