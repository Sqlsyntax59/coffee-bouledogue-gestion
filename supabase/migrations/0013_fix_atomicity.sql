-- Migration 0013: Fix Race Conditions in RPCs
-- Adds row-level locking (FOR UPDATE) and advisory locks for atomicity
-- Prevents double movements under concurrent requests
-- Date: 2026-02-19

-- ============================================================================
-- 1) post_consignment — Add FOR UPDATE on consignment row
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

  -- Lock the consignment row to prevent concurrent post/cancel
  SELECT status, retailer_id INTO v_current_status, v_retailer_id
  FROM consignments
  WHERE id = p_consignment_id
  FOR UPDATE;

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
      retailer_id, product_id, qty_delta, movement_type,
      source_table, source_id, note
    ) VALUES (
      v_retailer_id, v_item.product_id, v_item.qty_delivered,
      'CONSIGNMENT_POSTED', 'consignments', p_consignment_id,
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
-- 2) cancel_consignment — Add FOR UPDATE on consignment row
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

  -- Lock the consignment row to prevent concurrent post/cancel
  SELECT status, retailer_id INTO v_current_status, v_retailer_id
  FROM consignments
  WHERE id = p_consignment_id
  FOR UPDATE;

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
        retailer_id, product_id, qty_delta, movement_type,
        source_table, source_id, note
      ) VALUES (
        v_retailer_id, v_item.product_id, -v_item.qty_delivered,
        'CONSIGNMENT_CANCELLED', 'consignments', p_consignment_id,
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
-- 3) create_sales_report — Advisory lock per (retailer, product) for stock check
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

  -- Advisory lock on retailer to serialize stock operations
  PERFORM pg_advisory_xact_lock(hashtext(p_retailer_id::text));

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
      retailer_id, product_id, qty_delta, movement_type,
      source_table, source_id, note
    ) VALUES (
      p_retailer_id, v_product_id, -v_qty_sold,
      'SALE', 'sales_reports', v_report_id, p_note
    );
  END LOOP;

  RETURN v_report_id;
END;
$$;

-- ============================================================================
-- 4) create_adjustment — Advisory lock per (retailer, product) for stock check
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

  -- Advisory lock on retailer to serialize stock operations
  PERFORM pg_advisory_xact_lock(hashtext(p_retailer_id::text));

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
    retailer_id, product_id, qty_delta, movement_type,
    source_table, source_id, note
  ) VALUES (
    p_retailer_id, p_product_id, p_qty_delta,
    'ADJUSTMENT', 'adjustments', gen_random_uuid(), p_reason
  )
  RETURNING id INTO v_movement_id;

  RETURN v_movement_id;
END;
$$;

-- ============================================================================
-- 5) Re-grant (signatures unchanged, grants idempotent)
-- ============================================================================
GRANT EXECUTE ON FUNCTION post_consignment(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_consignment(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION create_sales_report(UUID, DATE, DATE, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION create_adjustment(UUID, UUID, INTEGER, TEXT) TO authenticated;
