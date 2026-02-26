-- 0019: Drop legacy stock_declarations tables
-- These tables were replaced by sales_reports + stock_movements (ledger) in 0006.
-- All application code references have been removed prior to this migration.

-- 1) Drop RLS policies on stock_declaration_items
DROP POLICY IF EXISTS stock_declaration_items_select ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_insert ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_update ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_delete ON stock_declaration_items;

-- 2) Drop RLS policies on stock_declarations
DROP POLICY IF EXISTS stock_declarations_select ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_insert ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_update ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_delete ON stock_declarations;

-- 3) Drop tables (items first due to FK)
DROP TABLE IF EXISTS stock_declaration_items;
DROP TABLE IF EXISTS stock_declarations;
