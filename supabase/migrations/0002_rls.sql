-- Migration RLS — Isolation Supplier / Retailer
-- Projet: Depot Supervision MVP
-- Version: Promptor v4.2 (Pro)
-- ============================================================================

-- ============================================================================
-- HELPERS
-- ============================================================================

-- Vérifie si l'utilisateur connecté est le supplier (admin fonctionnel)
CREATE OR REPLACE FUNCTION is_supplier()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM profiles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;

-- Retourne le retailer_id de l'utilisateur connecté (ou NULL si supplier)
CREATE OR REPLACE FUNCTION my_retailer_id()
RETURNS UUID
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT retailer_id
  FROM profiles
  WHERE user_id = auth.uid()
    AND role = 'retailer'
  LIMIT 1;
$$;

-- ============================================================================
-- ACTIVATION RLS
-- ============================================================================

ALTER TABLE retailers ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE consignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE consignment_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_declarations ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_declaration_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- POLICIES — RETAILERS
-- ============================================================================

-- Supplier : accès total
CREATE POLICY retailers_supplier_all
ON retailers
FOR ALL
TO authenticated
USING (is_supplier())
WITH CHECK (is_supplier());

-- Retailer : lecture de son propre retailer uniquement
CREATE POLICY retailers_retailer_read
ON retailers
FOR SELECT
TO authenticated
USING (id = my_retailer_id());

-- ============================================================================
-- POLICIES — PRODUCTS
-- ============================================================================

-- Supplier : accès total
CREATE POLICY products_supplier_all
ON products
FOR ALL
TO authenticated
USING (is_supplier())
WITH CHECK (is_supplier());

-- Retailer : lecture uniquement des produits livrés chez lui
CREATE POLICY products_retailer_read
ON products
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM consignment_items ci
    JOIN consignments c ON c.id = ci.consignment_id
    WHERE ci.product_id = products.id
      AND c.retailer_id = my_retailer_id()
  )
);

-- ============================================================================
-- POLICIES — CONSIGNMENTS
-- ============================================================================

-- Supplier : accès total
CREATE POLICY consignments_supplier_all
ON consignments
FOR ALL
TO authenticated
USING (is_supplier())
WITH CHECK (is_supplier());

-- Retailer : lecture de ses propres consignments
CREATE POLICY consignments_retailer_read
ON consignments
FOR SELECT
TO authenticated
USING (retailer_id = my_retailer_id());

-- ============================================================================
-- POLICIES — CONSIGNMENT_ITEMS
-- ============================================================================

-- Supplier : accès total
CREATE POLICY consignment_items_supplier_all
ON consignment_items
FOR ALL
TO authenticated
USING (is_supplier())
WITH CHECK (is_supplier());

-- Retailer : lecture des items de ses propres consignments
CREATE POLICY consignment_items_retailer_read
ON consignment_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM consignments c
    WHERE c.id = consignment_items.consignment_id
      AND c.retailer_id = my_retailer_id()
  )
);

-- ============================================================================
-- POLICIES — STOCK_DECLARATIONS
-- ============================================================================

-- Supplier : accès total
CREATE POLICY stock_declarations_supplier_all
ON stock_declarations
FOR ALL
TO authenticated
USING (is_supplier())
WITH CHECK (is_supplier());

-- Retailer : lecture de ses propres déclarations
CREATE POLICY stock_declarations_retailer_read
ON stock_declarations
FOR SELECT
TO authenticated
USING (retailer_id = my_retailer_id());

-- Retailer : création de ses propres déclarations
CREATE POLICY stock_declarations_retailer_insert
ON stock_declarations
FOR INSERT
TO authenticated
WITH CHECK (retailer_id = my_retailer_id());

-- Retailer : mise à jour de ses propres déclarations
CREATE POLICY stock_declarations_retailer_update
ON stock_declarations
FOR UPDATE
TO authenticated
USING (retailer_id = my_retailer_id())
WITH CHECK (retailer_id = my_retailer_id());

-- ============================================================================
-- POLICIES — STOCK_DECLARATION_ITEMS
-- ============================================================================

-- Supplier : accès total
CREATE POLICY stock_declaration_items_supplier_all
ON stock_declaration_items
FOR ALL
TO authenticated
USING (is_supplier())
WITH CHECK (is_supplier());

-- Retailer : lecture des items de ses propres déclarations
CREATE POLICY stock_declaration_items_retailer_read
ON stock_declaration_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM stock_declarations sd
    WHERE sd.id = stock_declaration_items.declaration_id
      AND sd.retailer_id = my_retailer_id()
  )
);

-- Retailer : création des items de ses propres déclarations
CREATE POLICY stock_declaration_items_retailer_insert
ON stock_declaration_items
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM stock_declarations sd
    WHERE sd.id = stock_declaration_items.declaration_id
      AND sd.retailer_id = my_retailer_id()
  )
);

-- Retailer : mise à jour des items de ses propres déclarations
CREATE POLICY stock_declaration_items_retailer_update
ON stock_declaration_items
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM stock_declarations sd
    WHERE sd.id = stock_declaration_items.declaration_id
      AND sd.retailer_id = my_retailer_id()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM stock_declarations sd
    WHERE sd.id = stock_declaration_items.declaration_id
      AND sd.retailer_id = my_retailer_id()
  )
);

-- Retailer : suppression des items de ses propres déclarations
CREATE POLICY stock_declaration_items_retailer_delete
ON stock_declaration_items
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM stock_declarations sd
    WHERE sd.id = stock_declaration_items.declaration_id
      AND sd.retailer_id = my_retailer_id()
  )
);

-- ============================================================================
-- POLICIES — PROFILES
-- ============================================================================

-- Supplier : accès total
CREATE POLICY profiles_supplier_all
ON profiles
FOR ALL
TO authenticated
USING (is_supplier())
WITH CHECK (is_supplier());

-- Retailer : lecture de son propre profil uniquement
CREATE POLICY profiles_retailer_read
ON profiles
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

-- ============================================================================
-- CHECKLIST TESTS RLS (DOCUMENTATION)
-- ============================================================================

/*
CHECKLIST DE TESTS RLS :

1. Retailer A ne voit QUE ses données
2. Retailer B ne voit QUE ses données
3. Retailer A ≠ Retailer B (isolation totale)
4. Retailer ne voit que les produits livrés chez lui
5. Supplier voit TOUT
6. Accès anonyme = 0 ligne
7. Retailer ne peut écrire que pour son retailer_id
*/
