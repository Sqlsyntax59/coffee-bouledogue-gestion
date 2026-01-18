-- Migration 0006: Ledger System (Stock Movements)
-- Additive-only: extends consignments, creates ledger tables, functions, RLS
-- Single source of truth: stock_movements (ledger)
-- stock_declarations become LEGACY/AUDIT only

-- ============================================================================
-- 1) ALTER consignments: add workflow columns
-- ============================================================================
ALTER TABLE consignments
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'POSTED', 'CANCELLED')),
  ADD COLUMN IF NOT EXISTS posted_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_consignments_status ON consignments(status);

-- ============================================================================
-- 2) CREATE stock_movements (ledger) — single source of truth
-- ============================================================================
CREATE TABLE IF NOT EXISTS stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_id UUID NOT NULL REFERENCES retailers(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  qty_delta INTEGER NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'CONSIGNMENT_POSTED',
    'SALE',
    'ADJUSTMENT',
    'CONSIGNMENT_CANCELLED'
  )),
  source_table TEXT NOT NULL,
  source_id UUID NOT NULL,
  note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_retailer_product ON stock_movements(retailer_id, product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_retailer_created ON stock_movements(retailer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_source ON stock_movements(source_table, source_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_type ON stock_movements(movement_type);

-- ============================================================================
-- 3) CREATE sales_reports + sales_report_items (weekly sales)
-- ============================================================================
CREATE TABLE IF NOT EXISTS sales_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_id UUID NOT NULL REFERENCES retailers(id) ON DELETE RESTRICT,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  note TEXT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(retailer_id, period_start, period_end)
);

CREATE INDEX IF NOT EXISTS idx_sales_reports_retailer_period ON sales_reports(retailer_id, period_start, period_end);

CREATE TABLE IF NOT EXISTS sales_report_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES sales_reports(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  qty_sold INTEGER NOT NULL CHECK (qty_sold >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_report_items_report ON sales_report_items(report_id);
CREATE INDEX IF NOT EXISTS idx_sales_report_items_product ON sales_report_items(product_id);

-- ============================================================================
-- 4) CREATE VIEW vw_current_stock (per retailer + product)
-- ============================================================================
CREATE OR REPLACE VIEW vw_current_stock AS
SELECT
  retailer_id,
  product_id,
  SUM(qty_delta) AS qty_on_hand
FROM stock_movements
GROUP BY retailer_id, product_id;

-- ============================================================================
-- 5) FUNCTION: post_consignment (admin only, idempotent)
-- ============================================================================
CREATE OR REPLACE FUNCTION post_consignment(p_consignment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_current_status TEXT;
  v_retailer_id UUID;
  v_item RECORD;
BEGIN
  -- Guard: only admin/supplier can post
  v_is_supplier := is_supplier();
  IF NOT v_is_supplier THEN
    RAISE EXCEPTION 'Access denied: only supplier can post consignments';
  END IF;

  -- Get consignment status
  SELECT status, retailer_id INTO v_current_status, v_retailer_id
  FROM consignments
  WHERE id = p_consignment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consignment not found: %', p_consignment_id;
  END IF;

  -- Idempotent: if already POSTED, do nothing
  IF v_current_status = 'POSTED' THEN
    RETURN;
  END IF;

  IF v_current_status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Cannot post a cancelled consignment';
  END IF;

  -- Create ledger entries for each item
  FOR v_item IN
    SELECT product_id, qty_delivered
    FROM consignment_items
    WHERE consignment_id = p_consignment_id
  LOOP
    INSERT INTO stock_movements (
      retailer_id,
      product_id,
      qty_delta,
      movement_type,
      source_table,
      source_id,
      note
    ) VALUES (
      v_retailer_id,
      v_item.product_id,
      v_item.qty_delivered,
      'CONSIGNMENT_POSTED',
      'consignments',
      p_consignment_id,
      'Posted consignment'
    );
  END LOOP;

  -- Update consignment status
  UPDATE consignments
  SET status = 'POSTED', posted_at = now()
  WHERE id = p_consignment_id;
END;
$$;

-- ============================================================================
-- 6) FUNCTION: cancel_consignment (admin only, reversal if POSTED)
-- ============================================================================
CREATE OR REPLACE FUNCTION cancel_consignment(
  p_consignment_id UUID,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_current_status TEXT;
  v_retailer_id UUID;
  v_item RECORD;
BEGIN
  -- Guard: only admin/supplier can cancel
  v_is_supplier := is_supplier();
  IF NOT v_is_supplier THEN
    RAISE EXCEPTION 'Access denied: only supplier can cancel consignments';
  END IF;

  -- Get consignment status
  SELECT status, retailer_id INTO v_current_status, v_retailer_id
  FROM consignments
  WHERE id = p_consignment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consignment not found: %', p_consignment_id;
  END IF;

  IF v_current_status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Consignment already cancelled';
  END IF;

  -- If consignment is POSTED, create reversal movements
  IF v_current_status = 'POSTED' THEN
    FOR v_item IN
      SELECT product_id, qty_delivered
      FROM consignment_items
      WHERE consignment_id = p_consignment_id
    LOOP
      INSERT INTO stock_movements (
        retailer_id,
        product_id,
        qty_delta,
        movement_type,
        source_table,
        source_id,
        note
      ) VALUES (
        v_retailer_id,
        v_item.product_id,
        -v_item.qty_delivered,
        'CONSIGNMENT_CANCELLED',
        'consignments',
        p_consignment_id,
        p_reason
      );
    END LOOP;
  END IF;

  -- Update consignment status
  UPDATE consignments
  SET status = 'CANCELLED', cancelled_at = now(), cancel_reason = p_reason
  WHERE id = p_consignment_id;
END;
$$;

-- ============================================================================
-- 7) FUNCTION: create_sales_report (admin: any retailer; retailer: own only)
-- ============================================================================
CREATE OR REPLACE FUNCTION create_sales_report(
  p_retailer_id UUID,
  p_period_start DATE,
  p_period_end DATE,
  p_note TEXT,
  p_items JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_my_retailer UUID;
  v_report_id UUID;
  v_item JSONB;
  v_product_id UUID;
  v_qty_sold INTEGER;
  v_current_stock INTEGER;
BEGIN
  -- Guard: check authorization
  v_is_supplier := is_supplier();
  v_my_retailer := my_retailer_id();

  IF NOT v_is_supplier AND (v_my_retailer IS NULL OR v_my_retailer != p_retailer_id) THEN
    RAISE EXCEPTION 'Access denied: cannot create sales report for other retailer';
  END IF;

  -- Create sales_reports entry
  INSERT INTO sales_reports (retailer_id, period_start, period_end, note)
  VALUES (p_retailer_id, p_period_start, p_period_end, p_note)
  RETURNING id INTO v_report_id;

  -- Process each item
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_qty_sold := (v_item->>'qty_sold')::INTEGER;

    -- Validate qty_sold >= 0
    IF v_qty_sold < 0 THEN
      RAISE EXCEPTION 'qty_sold must be >= 0 for product %', v_product_id;
    END IF;

    -- Check stock sufficiency (anti negative stock)
    SELECT COALESCE(SUM(qty_delta), 0) INTO v_current_stock
    FROM stock_movements
    WHERE retailer_id = p_retailer_id AND product_id = v_product_id;

    IF v_current_stock < v_qty_sold THEN
      RAISE EXCEPTION 'Insufficient stock for product %: current=%, requested=%',
        v_product_id, v_current_stock, v_qty_sold;
    END IF;

    -- Insert sales_report_items
    INSERT INTO sales_report_items (report_id, product_id, qty_sold)
    VALUES (v_report_id, v_product_id, v_qty_sold);

    -- Create ledger entry (negative qty_delta for SALE)
    INSERT INTO stock_movements (
      retailer_id,
      product_id,
      qty_delta,
      movement_type,
      source_table,
      source_id,
      note
    ) VALUES (
      p_retailer_id,
      v_product_id,
      -v_qty_sold,
      'SALE',
      'sales_reports',
      v_report_id,
      p_note
    );
  END LOOP;

  RETURN v_report_id;
END;
$$;

-- ============================================================================
-- 8) FUNCTION: create_adjustment (admin: any; retailer: own only)
-- ============================================================================
CREATE OR REPLACE FUNCTION create_adjustment(
  p_retailer_id UUID,
  p_product_id UUID,
  p_qty_delta INTEGER,
  p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_my_retailer UUID;
  v_current_stock INTEGER;
  v_movement_id UUID;
BEGIN
  -- Guard: check authorization
  v_is_supplier := is_supplier();
  v_my_retailer := my_retailer_id();

  IF NOT v_is_supplier AND (v_my_retailer IS NULL OR v_my_retailer != p_retailer_id) THEN
    RAISE EXCEPTION 'Access denied: cannot create adjustment for other retailer';
  END IF;

  -- If negative adjustment, enforce non-negative stock
  IF p_qty_delta < 0 THEN
    SELECT COALESCE(SUM(qty_delta), 0) INTO v_current_stock
    FROM stock_movements
    WHERE retailer_id = p_retailer_id AND product_id = p_product_id;

    IF v_current_stock + p_qty_delta < 0 THEN
      RAISE EXCEPTION 'Adjustment would result in negative stock: current=%, delta=%',
        v_current_stock, p_qty_delta;
    END IF;
  END IF;

  -- Create ledger entry
  INSERT INTO stock_movements (
    retailer_id,
    product_id,
    qty_delta,
    movement_type,
    source_table,
    source_id,
    note
  ) VALUES (
    p_retailer_id,
    p_product_id,
    p_qty_delta,
    'ADJUSTMENT',
    'adjustments',
    gen_random_uuid(),
    p_reason
  )
  RETURNING id INTO v_movement_id;

  RETURN v_movement_id;
END;
$$;

-- ============================================================================
-- 9) FUNCTION: ledger_statement_lines (ledger-based export)
-- ============================================================================
CREATE OR REPLACE FUNCTION ledger_statement_lines(
  p_retailer_id UUID,
  p_period TEXT
)
RETURNS TABLE (
  product_id UUID,
  sku TEXT,
  name TEXT,
  delivered_in_period BIGINT,
  sold_in_period BIGINT,
  adjustments_in_period BIGINT,
  net_delta_in_period BIGINT,
  stock_end_period BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier BOOLEAN;
  v_my_retailer UUID;
  v_period_start TIMESTAMPTZ;
  v_period_end TIMESTAMPTZ;
BEGIN
  -- Guard: check authorization
  v_is_supplier := is_supplier();
  v_my_retailer := my_retailer_id();

  IF NOT v_is_supplier AND (v_my_retailer IS NULL OR v_my_retailer != p_retailer_id) THEN
    RAISE EXCEPTION 'Access denied: cannot access other retailer data';
  END IF;

  -- Parse period (YYYY-MM)
  v_period_start := (p_period || '-01')::DATE;
  v_period_end := (v_period_start + INTERVAL '1 month' - INTERVAL '1 second')::TIMESTAMPTZ;

  RETURN QUERY
  WITH
    products_list AS (
      SELECT DISTINCT p.id, p.sku, p.name
      FROM products p
      JOIN stock_movements sm ON sm.product_id = p.id
      WHERE sm.retailer_id = p_retailer_id
    ),
    delivered AS (
      SELECT
        product_id,
        SUM(qty_delta)::BIGINT AS qty
      FROM stock_movements
      WHERE retailer_id = p_retailer_id
        AND movement_type = 'CONSIGNMENT_POSTED'
        AND created_at >= v_period_start
        AND created_at <= v_period_end
      GROUP BY product_id
    ),
    sold AS (
      SELECT
        product_id,
        ABS(SUM(qty_delta))::BIGINT AS qty
      FROM stock_movements
      WHERE retailer_id = p_retailer_id
        AND movement_type = 'SALE'
        AND created_at >= v_period_start
        AND created_at <= v_period_end
      GROUP BY product_id
    ),
    adjustments AS (
      SELECT
        product_id,
        SUM(qty_delta)::BIGINT AS qty
      FROM stock_movements
      WHERE retailer_id = p_retailer_id
        AND movement_type = 'ADJUSTMENT'
        AND created_at >= v_period_start
        AND created_at <= v_period_end
      GROUP BY product_id
    ),
    net_delta AS (
      SELECT
        product_id,
        SUM(qty_delta)::BIGINT AS qty
      FROM stock_movements
      WHERE retailer_id = p_retailer_id
        AND created_at >= v_period_start
        AND created_at <= v_period_end
      GROUP BY product_id
    ),
    stock_end AS (
      SELECT
        product_id,
        SUM(qty_delta)::BIGINT AS qty
      FROM stock_movements
      WHERE retailer_id = p_retailer_id
        AND created_at <= v_period_end
      GROUP BY product_id
    )
  SELECT
    pl.id AS product_id,
    pl.sku,
    pl.name,
    COALESCE(d.qty, 0) AS delivered_in_period,
    COALESCE(s.qty, 0) AS sold_in_period,
    COALESCE(a.qty, 0) AS adjustments_in_period,
    COALESCE(nd.qty, 0) AS net_delta_in_period,
    COALESCE(se.qty, 0) AS stock_end_period
  FROM products_list pl
  LEFT JOIN delivered d ON d.product_id = pl.id
  LEFT JOIN sold s ON s.product_id = pl.id
  LEFT JOIN adjustments a ON a.product_id = pl.id
  LEFT JOIN net_delta nd ON nd.product_id = pl.id
  LEFT JOIN stock_end se ON se.product_id = pl.id
  ORDER BY pl.sku;
END;
$$;

-- ============================================================================
-- 10) GRANT EXECUTE to authenticated
-- ============================================================================
GRANT EXECUTE ON FUNCTION post_consignment(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_consignment(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION create_sales_report(UUID, DATE, DATE, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION create_adjustment(UUID, UUID, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION ledger_statement_lines(UUID, TEXT) TO authenticated;
