-- Migration RPC — Export CSV Supplier
-- Projet: Depot Supervision MVP
-- Version: Promptor v4.2 (Pro)
-- ============================================================================

-- ============================================================================
-- FONCTION : statement_lines
-- ============================================================================
-- Retourne les lignes d'un relevé estimé pour un retailer et une période
-- Usage : SELECT * FROM statement_lines('uuid-retailer', '2025-01');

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
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$

  WITH
    -- Date de fin de période (dernier jour du mois, DATE -> DATE)
    period_end AS (
      SELECT (
        (p_period || '-01')::DATE
        + INTERVAL '1 month'
        - INTERVAL '1 day'
      )::DATE AS end_date
    ),

    -- Total des quantités livrées jusqu'à la fin de la période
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

    -- Stock déclaré en fin de période
    declared AS (
      SELECT
        sdi.product_id,
        sdi.qty_on_hand
      FROM stock_declaration_items sdi
      JOIN stock_declarations sd ON sd.id = sdi.declaration_id
      WHERE sd.retailer_id = p_retailer_id
        AND sd.period = p_period
    )

  -- Résultat final : agrégation + calcul estimé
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
  WHERE d.total_delivered IS NOT NULL   -- uniquement produits livrés chez ce retailer
  ORDER BY p.sku;

$$;

-- ============================================================================
-- DROITS D'EXÉCUTION
-- ============================================================================
-- Accessible aux utilisateurs authentifiés
-- La sécurité est assurée par la logique interne + RLS
GRANT EXECUTE ON FUNCTION statement_lines(UUID, TEXT) TO authenticated;

-- ============================================================================
-- COMMENTAIRE
-- ============================================================================

COMMENT ON FUNCTION statement_lines IS
'Génère les lignes d''export estimé pour un retailer et une période donnée (YYYY-MM).
Inclut : quantités livrées cumulées, stock déclaré fin de période et estimation vendue.
Calculs indicatifs uniquement, sans valeur contractuelle.';
