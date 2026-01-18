-- Migration initiale — Gestion de stock consignation
-- Idempotente, sans DROP, sans RLS

-- Retailers (détaillants/dépôts)
CREATE TABLE IF NOT EXISTS retailers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Products (références produits)
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Consignments (livraisons de consignation)
CREATE TABLE IF NOT EXISTS consignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_id UUID NOT NULL REFERENCES retailers(id) ON DELETE RESTRICT,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Consignment items (lignes de livraison)
CREATE TABLE IF NOT EXISTS consignment_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consignment_id UUID NOT NULL REFERENCES consignments(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  qty_delivered INTEGER NOT NULL CHECK (qty_delivered >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Stock declarations (déclarations de stock mensuelles)
CREATE TABLE IF NOT EXISTS stock_declarations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_id UUID NOT NULL REFERENCES retailers(id) ON DELETE RESTRICT,
  period TEXT NOT NULL CHECK (period ~ '^\d{4}-\d{2}$'),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(retailer_id, period)
);

-- Stock declaration items (lignes de déclaration)
CREATE TABLE IF NOT EXISTS stock_declaration_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  declaration_id UUID NOT NULL REFERENCES stock_declarations(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  qty_on_hand INTEGER NOT NULL CHECK (qty_on_hand >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Profiles (liens utilisateurs → retailers)
CREATE TABLE IF NOT EXISTS profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'retailer')),
  retailer_id UUID REFERENCES retailers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index de performance
CREATE INDEX IF NOT EXISTS idx_consignments_retailer ON consignments(retailer_id);
CREATE INDEX IF NOT EXISTS idx_consignment_items_consignment ON consignment_items(consignment_id);
CREATE INDEX IF NOT EXISTS idx_stock_declarations_retailer_period ON stock_declarations(retailer_id, period);
CREATE INDEX IF NOT EXISTS idx_stock_declaration_items_declaration ON stock_declaration_items(declaration_id);
CREATE INDEX IF NOT EXISTS idx_profiles_retailer ON profiles(retailer_id);
