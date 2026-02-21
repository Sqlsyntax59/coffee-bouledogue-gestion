-- ==========================================================================
-- verify-beta.sql — Requêtes de vérification post-seed beta
-- Exécuter dans Supabase SQL Editor ou psql
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. Liste des beta retailers
-- Attendu : 3 lignes (Beta Retailer 1, 2, 3), tous is_active = true
-- --------------------------------------------------------------------------
SELECT id, name, is_active, created_at
FROM retailers
WHERE name LIKE 'Beta Retailer%'
ORDER BY name;

-- --------------------------------------------------------------------------
-- 2. Consignments et items pour les beta retailers
-- Attendu : 3 consignments POSTED, chacun avec 2 items (qty_delivered=100)
-- --------------------------------------------------------------------------
SELECT
  r.name AS retailer,
  c.id AS consignment_id,
  c.status,
  c.posted_at,
  ci.product_id,
  p.sku,
  ci.qty_delivered
FROM consignments c
JOIN retailers r ON r.id = c.retailer_id
JOIN consignment_items ci ON ci.consignment_id = c.id
JOIN products p ON p.id = ci.product_id
WHERE r.name LIKE 'Beta Retailer%'
ORDER BY r.name, p.sku;

-- --------------------------------------------------------------------------
-- 3. Résumé des stock_movements par retailer et type
-- Attendu :
--   R1: CONSIGNMENT_POSTED=+200, SALE=-40
--   R2: CONSIGNMENT_POSTED=+200, SALE=-40, ADJUSTMENT=-5
--   R3: CONSIGNMENT_POSTED=+200
-- --------------------------------------------------------------------------
SELECT
  r.name AS retailer,
  sm.movement_type,
  COUNT(*) AS nb_mouvements,
  SUM(sm.qty_delta) AS total_qty_delta
FROM stock_movements sm
JOIN retailers r ON r.id = sm.retailer_id
WHERE r.name LIKE 'Beta Retailer%'
GROUP BY r.name, sm.movement_type
ORDER BY r.name, sm.movement_type;

-- --------------------------------------------------------------------------
-- 4. Stock actuel via vw_current_stock (avec noms produits)
-- Attendu :
--   R1: CBD-FLOWER=80, CBD-RESIN=80
--   R2: CBD-FLOWER=75, CBD-RESIN=80
--   R3: CBD-FLOWER=100, CBD-RESIN=100
-- --------------------------------------------------------------------------
SELECT
  r.name AS retailer,
  p.sku,
  p.name AS product_name,
  vcs.qty_on_hand
FROM vw_current_stock vcs
JOIN retailers r ON r.id = vcs.retailer_id
JOIN products p ON p.id = vcs.product_id
WHERE r.name LIKE 'Beta Retailer%'
ORDER BY r.name, p.sku;

-- --------------------------------------------------------------------------
-- 5. Vérification formule stock : delivered - sold + adjustments = stock_end
-- La colonne ecart doit être 0 pour toutes les lignes
-- --------------------------------------------------------------------------
WITH beta_retailers AS (
  SELECT id, name FROM retailers WHERE name LIKE 'Beta Retailer%'
),
delivered AS (
  SELECT sm.retailer_id, sm.product_id, SUM(sm.qty_delta) AS qty
  FROM stock_movements sm
  JOIN beta_retailers br ON br.id = sm.retailer_id
  WHERE sm.movement_type = 'CONSIGNMENT_POSTED'
  GROUP BY sm.retailer_id, sm.product_id
),
sold AS (
  SELECT sm.retailer_id, sm.product_id, SUM(ABS(sm.qty_delta)) AS qty
  FROM stock_movements sm
  JOIN beta_retailers br ON br.id = sm.retailer_id
  WHERE sm.movement_type = 'SALE'
  GROUP BY sm.retailer_id, sm.product_id
),
adjustments AS (
  SELECT sm.retailer_id, sm.product_id, SUM(sm.qty_delta) AS qty
  FROM stock_movements sm
  JOIN beta_retailers br ON br.id = sm.retailer_id
  WHERE sm.movement_type = 'ADJUSTMENT'
  GROUP BY sm.retailer_id, sm.product_id
),
stock_actual AS (
  SELECT retailer_id, product_id, qty_on_hand
  FROM vw_current_stock vcs
  JOIN beta_retailers br ON br.id = vcs.retailer_id
)
SELECT
  br.name AS retailer,
  p.sku,
  COALESCE(d.qty, 0) AS delivered,
  COALESCE(s.qty, 0) AS sold,
  COALESCE(a.qty, 0) AS adjustments,
  COALESCE(d.qty, 0) - COALESCE(s.qty, 0) + COALESCE(a.qty, 0) AS stock_calcule,
  sa.qty_on_hand AS stock_reel,
  sa.qty_on_hand - (COALESCE(d.qty, 0) - COALESCE(s.qty, 0) + COALESCE(a.qty, 0)) AS ecart
FROM beta_retailers br
CROSS JOIN products p
LEFT JOIN delivered d ON d.retailer_id = br.id AND d.product_id = p.id
LEFT JOIN sold s ON s.retailer_id = br.id AND s.product_id = p.id
LEFT JOIN adjustments a ON a.retailer_id = br.id AND a.product_id = p.id
LEFT JOIN stock_actual sa ON sa.retailer_id = br.id AND sa.product_id = p.id
WHERE p.is_active = true
ORDER BY br.name, p.sku;

-- --------------------------------------------------------------------------
-- 6. Sales reports existants pour les beta retailers (période M-1)
-- Attendu : 2 rapports (R1 et R2), R3 absent
-- --------------------------------------------------------------------------
SELECT
  r.name AS retailer,
  sr.id AS report_id,
  sr.period_start,
  sr.period_end,
  sr.note,
  sr.submitted_at,
  sri.product_id,
  p.sku,
  sri.qty_sold
FROM sales_reports sr
JOIN retailers r ON r.id = sr.retailer_id
JOIN sales_report_items sri ON sri.report_id = sr.id
JOIN products p ON p.id = sri.product_id
WHERE r.name LIKE 'Beta Retailer%'
  AND sr.period_start = date_trunc('month', now() - interval '1 month')::date
  AND sr.period_end = (date_trunc('month', now()) - interval '1 day')::date
ORDER BY r.name, p.sku;

-- --------------------------------------------------------------------------
-- 7. Retailers sans sales_report pour M-1 (détection missing)
-- Attendu : seul "Beta Retailer 3" apparaît
-- --------------------------------------------------------------------------
SELECT
  r.id AS retailer_id,
  r.name AS retailer
FROM retailers r
LEFT JOIN sales_reports sr
  ON sr.retailer_id = r.id
  AND sr.period_start = date_trunc('month', now() - interval '1 month')::date
  AND sr.period_end = (date_trunc('month', now()) - interval '1 day')::date
WHERE r.name LIKE 'Beta Retailer%'
  AND r.is_active = true
  AND sr.id IS NULL
ORDER BY r.name;

-- --------------------------------------------------------------------------
-- 8. Reminder logs pour la période M-1
-- Attendu après 1er run cron : 1 ligne pour R3, status=SENT
-- --------------------------------------------------------------------------
SELECT
  rl.id,
  r.name AS retailer,
  rl.period,
  rl.reminder_type,
  rl.status,
  rl.error,
  rl.created_at
FROM reminder_logs rl
JOIN retailers r ON r.id = rl.retailer_id
WHERE rl.period = to_char(now() - interval '1 month', 'YYYY-MM')
ORDER BY r.name;

-- --------------------------------------------------------------------------
-- 9. Idempotence check : max 1 reminder par retailer+period+type
-- Attendu : toutes les lignes ont nb_reminders = 1
-- --------------------------------------------------------------------------
SELECT
  r.name AS retailer,
  rl.period,
  rl.reminder_type,
  COUNT(*) AS nb_reminders
FROM reminder_logs rl
JOIN retailers r ON r.id = rl.retailer_id
WHERE rl.period = to_char(now() - interval '1 month', 'YYYY-MM')
GROUP BY r.name, rl.period, rl.reminder_type
HAVING COUNT(*) > 1
ORDER BY r.name;
-- Si cette requête retourne 0 ligne, l'idempotence est respectée

-- --------------------------------------------------------------------------
-- 10. Invariant : stock >= 0 pour tous les retailers
-- Attendu : 0 ligne retournée (aucun stock négatif)
-- --------------------------------------------------------------------------
SELECT
  r.name AS retailer,
  p.sku,
  vcs.qty_on_hand
FROM vw_current_stock vcs
JOIN retailers r ON r.id = vcs.retailer_id
JOIN products p ON p.id = vcs.product_id
WHERE vcs.qty_on_hand < 0
ORDER BY r.name, p.sku;
-- Si cette requête retourne des lignes, il y a un problème d'intégrité du ledger
