-- ============================================================================
-- RESET PRODUCTION DATA — Suppression TOTALE des retailers et données métier
-- ============================================================================
-- Version: 1.0
-- Date: 2026-01-19
-- Objectif: Repartir sur une base propre (structure conservée, retailers supprimés)
--
-- ATTENTION: Script DESTRUCTIF - À exécuter UNIQUEMENT après validation
-- ============================================================================

-- ============================================================================
-- PHASE 1: INVENTAIRE (DRY-RUN) — Ne rien supprimer, juste compter
-- ============================================================================

-- Comptage des retailers (sauf supplier)
SELECT
  'retailers' AS table_name,
  COUNT(*) AS total_rows,
  COUNT(*) FILTER (WHERE role.role = 'admin') AS supplier_count,
  COUNT(*) FILTER (WHERE role.role = 'retailer') AS retailer_count
FROM retailers r
LEFT JOIN profiles role ON role.retailer_id = r.id;

-- Comptage des profiles retailers
SELECT
  'profiles (retailers only)' AS table_name,
  COUNT(*) AS total_rows
FROM profiles
WHERE role = 'retailer';

-- Comptage des consignments
SELECT
  'consignments' AS table_name,
  COUNT(*) AS total_rows,
  COUNT(*) FILTER (WHERE status = 'DRAFT') AS draft,
  COUNT(*) FILTER (WHERE status = 'POSTED') AS posted,
  COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled
FROM consignments;

-- Comptage des consignment_items
SELECT
  'consignment_items' AS table_name,
  COUNT(*) AS total_rows,
  COALESCE(SUM(qty_delivered), 0) AS total_qty
FROM consignment_items;

-- Comptage des stock_movements (ledger)
SELECT
  'stock_movements' AS table_name,
  COUNT(*) AS total_rows,
  COUNT(*) FILTER (WHERE movement_type = 'CONSIGNMENT_POSTED') AS consignments_posted,
  COUNT(*) FILTER (WHERE movement_type = 'CONSIGNMENT_CANCELLED') AS consignments_cancelled,
  COUNT(*) FILTER (WHERE movement_type = 'SALE') AS sales,
  COUNT(*) FILTER (WHERE movement_type = 'ADJUSTMENT') AS adjustments
FROM stock_movements;

-- Comptage des sales_reports
SELECT
  'sales_reports' AS table_name,
  COUNT(*) AS total_rows
FROM sales_reports;

-- Comptage des sales_report_items
SELECT
  'sales_report_items' AS table_name,
  COUNT(*) AS total_rows,
  COALESCE(SUM(qty_sold), 0) AS total_qty_sold
FROM sales_report_items;

-- Comptage des stock_declarations (LEGACY)
SELECT
  'stock_declarations (LEGACY)' AS table_name,
  COUNT(*) AS total_rows
FROM stock_declarations;

-- Comptage des stock_declaration_items (LEGACY)
SELECT
  'stock_declaration_items (LEGACY)' AS table_name,
  COUNT(*) AS total_rows
FROM stock_declaration_items;

-- Liste des retailers à supprimer (avec leur user_id)
SELECT
  r.id AS retailer_id,
  r.name AS retailer_name,
  r.is_active,
  p.user_id,
  u.email,
  u.created_at AS user_created_at
FROM retailers r
LEFT JOIN profiles p ON p.retailer_id = r.id AND p.role = 'retailer'
LEFT JOIN auth.users u ON u.id = p.user_id
ORDER BY r.created_at;

-- Résumé total
SELECT
  'RÉSUMÉ INVENTAIRE' AS section,
  (SELECT COUNT(*) FROM retailers WHERE id IN (SELECT retailer_id FROM profiles WHERE role = 'retailer')) AS retailers_to_delete,
  (SELECT COUNT(*) FROM profiles WHERE role = 'retailer') AS retailer_users_to_delete,
  (SELECT COUNT(*) FROM consignments) AS consignments_to_delete,
  (SELECT COUNT(*) FROM stock_movements) AS stock_movements_to_delete,
  (SELECT COUNT(*) FROM sales_reports) AS sales_reports_to_delete;

-- ============================================================================
-- PHASE 2: SUPPRESSION SÉCURISÉE (TRANSACTION)
-- ============================================================================
-- ⚠️ EXÉCUTER UNIQUEMENT APRÈS VALIDATION DE L'INVENTAIRE
-- ⚠️ Cette section doit être copiée et exécutée SÉPARÉMENT
-- ============================================================================

/*
BEGIN;

-- Protection: CTE des retailer_id à supprimer (exclut explicitement les admin)
WITH retailers_to_delete AS (
  SELECT DISTINCT retailer_id
  FROM profiles
  WHERE role = 'retailer'
    AND retailer_id IS NOT NULL
    -- Protection supplémentaire: exclure tout retailer_id lié à un admin
    AND retailer_id NOT IN (
      SELECT retailer_id FROM profiles WHERE role = 'admin' AND retailer_id IS NOT NULL
    )
)

-- 1. Supprimer sales_report_items (cascade via sales_reports, mais explicite pour clarté)
DELETE FROM sales_report_items
WHERE report_id IN (
  SELECT id FROM sales_reports
  WHERE retailer_id IN (SELECT * FROM retailers_to_delete)
);

-- 2. Supprimer sales_reports
DELETE FROM sales_reports
WHERE retailer_id IN (SELECT * FROM retailers_to_delete);

-- 3. Supprimer consignment_items (cascade via consignments, mais explicite)
DELETE FROM consignment_items
WHERE consignment_id IN (
  SELECT id FROM consignments
  WHERE retailer_id IN (SELECT * FROM retailers_to_delete)
);

-- 4. Supprimer consignments
DELETE FROM consignments
WHERE retailer_id IN (SELECT * FROM retailers_to_delete);

-- 5. Supprimer stock_movements (ledger)
DELETE FROM stock_movements
WHERE retailer_id IN (SELECT * FROM retailers_to_delete);

-- 6. Supprimer stock_declaration_items (LEGACY - cascade via stock_declarations)
DELETE FROM stock_declaration_items
WHERE declaration_id IN (
  SELECT id FROM stock_declarations
  WHERE retailer_id IN (SELECT * FROM retailers_to_delete)
);

-- 7. Supprimer stock_declarations (LEGACY)
DELETE FROM stock_declarations
WHERE retailer_id IN (SELECT * FROM retailers_to_delete);

-- 8. Supprimer profiles retailers
-- Note: Protection explicite contre suppression admin
DELETE FROM profiles
WHERE role = 'retailer'
  AND retailer_id IN (SELECT * FROM retailers_to_delete);

-- 9. Supprimer auth.users retailers (si pas déjà fait par cascade)
-- Protection: liste explicite des user_id à supprimer
DELETE FROM auth.users
WHERE id IN (
  SELECT user_id FROM profiles
  WHERE role = 'retailer'
    AND retailer_id IN (SELECT * FROM retailers_to_delete)
);

-- 10. Supprimer retailers
DELETE FROM retailers
WHERE id IN (SELECT * FROM retailers_to_delete);

-- Vérification finale
SELECT
  'POST-SUPPRESSION' AS phase,
  (SELECT COUNT(*) FROM retailers) AS remaining_retailers,
  (SELECT COUNT(*) FROM profiles WHERE role = 'retailer') AS remaining_retailer_profiles,
  (SELECT COUNT(*) FROM consignments) AS remaining_consignments,
  (SELECT COUNT(*) FROM stock_movements) AS remaining_stock_movements,
  (SELECT COUNT(*) FROM sales_reports) AS remaining_sales_reports;

-- Si tout est OK, commiter
COMMIT;

-- En cas de problème, annuler
-- ROLLBACK;
*/

-- ============================================================================
-- PHASE 3: VÉRIFICATION POST-CLEAN
-- ============================================================================

-- Vérifier qu'il ne reste aucun retailer
SELECT COUNT(*) AS should_be_zero FROM retailers WHERE id IN (SELECT retailer_id FROM profiles WHERE role = 'retailer');

-- Vérifier qu'il ne reste aucun profile retailer
SELECT COUNT(*) AS should_be_zero FROM profiles WHERE role = 'retailer';

-- Vérifier qu'il ne reste aucune donnée métier
SELECT
  'VÉRIFICATION FINALE' AS section,
  (SELECT COUNT(*) FROM consignments) AS consignments,
  (SELECT COUNT(*) FROM stock_movements) AS stock_movements,
  (SELECT COUNT(*) FROM sales_reports) AS sales_reports,
  (SELECT COUNT(*) FROM stock_declarations) AS stock_declarations_legacy;

-- Vérifier intégrité référentielle
-- Toutes ces requêtes doivent retourner 0 résultat
SELECT 'orphan consignment_items' AS check_name, COUNT(*) AS should_be_zero
FROM consignment_items ci
LEFT JOIN consignments c ON c.id = ci.consignment_id
WHERE c.id IS NULL;

SELECT 'orphan sales_report_items' AS check_name, COUNT(*) AS should_be_zero
FROM sales_report_items sri
LEFT JOIN sales_reports sr ON sr.id = sri.report_id
WHERE sr.id IS NULL;

SELECT 'orphan stock_movements' AS check_name, COUNT(*) AS should_be_zero
FROM stock_movements sm
LEFT JOIN retailers r ON r.id = sm.retailer_id
WHERE r.id IS NULL;

-- ============================================================================
-- ALERTES ET RECOMMANDATIONS
-- ============================================================================

-- Identifier le supplier (à conserver)
SELECT
  'SUPPLIER ACCOUNT (À CONSERVER)' AS alert,
  r.id AS retailer_id,
  r.name,
  p.user_id,
  u.email
FROM profiles p
JOIN auth.users u ON u.id = p.user_id
LEFT JOIN retailers r ON r.id = p.retailer_id
WHERE p.role = 'admin';

-- Vérifier l'absence de contraintes bloquantes
SELECT
  conname AS constraint_name,
  conrelid::regclass AS table_name,
  confrelid::regclass AS referenced_table
FROM pg_constraint
WHERE contype = 'f'
  AND confrelid = 'retailers'::regclass;
