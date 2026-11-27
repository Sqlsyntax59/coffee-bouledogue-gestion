-- Migration 0027: corrections to BIZ-02 (migration 0026), found by review on 2026-11-27.
--
-- 1) request_adjustment: a retailer's negative adjustment (loss/breakage) failed with
--    "null value in column source_id": the ledger row was inserted before the request id
--    existed. The request id is now generated first and used as source_id directly.
-- 2) D2 was announced in 0026 but not applied: the policies stock_movements_insert and
--    stock_movements_delete (supplier direct writes, risk SEC-04) were not the names 0026
--    dropped. They are dropped here. SECURITY DEFINER RPCs keep writing the ledger.
--
-- NON-DESTRUCTIVE: function bodies replaced, policies dropped. No data change.
-- Idempotent: CREATE OR REPLACE FUNCTION, DROP POLICY IF EXISTS.

-- ============================================================================
-- 1) request_adjustment: generate the request id first
-- ============================================================================

CREATE OR REPLACE FUNCTION public.request_adjustment(
  p_retailer_id UUID,
  p_product_id  UUID,
  p_qty_delta   INTEGER,
  p_reason      TEXT
)
RETURNS UUID   -- returns the request id
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_is_supplier   BOOLEAN;
  v_my_retailer   UUID;
  v_caller        UUID;
  v_current_stock INTEGER;
  v_movement_id   UUID;
  v_request_id    UUID := gen_random_uuid();
  v_apply_now     BOOLEAN;
BEGIN
  IF p_qty_delta = 0 THEN
    RAISE EXCEPTION 'qty_delta cannot be zero';
  END IF;
  IF p_reason IS NULL OR trim(p_reason) = '' THEN
    RAISE EXCEPTION 'reason is required';
  END IF;

  v_caller      := auth.uid();
  v_is_supplier := is_supplier();
  v_my_retailer := my_retailer_id();

  IF NOT v_is_supplier THEN
    IF v_my_retailer IS NULL OR v_my_retailer <> p_retailer_id THEN
      RAISE EXCEPTION 'Access denied: retailer mismatch or not authenticated';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(('x' || encode(p_retailer_id::text::bytea, 'hex'))::bit(64)::bigint);

  -- Supplier: always immediate | Retailer negative (D1): immediate | Retailer positive: PENDING
  v_apply_now := v_is_supplier OR p_qty_delta < 0;

  IF v_apply_now THEN
    SELECT COALESCE(SUM(qty_delta), 0) INTO v_current_stock
    FROM stock_movements
    WHERE retailer_id = p_retailer_id AND product_id = p_product_id;

    IF v_current_stock + p_qty_delta < 0 THEN
      RAISE EXCEPTION 'Insufficient stock: current=%, delta=%, result=%',
        v_current_stock, p_qty_delta, v_current_stock + p_qty_delta;
    END IF;

    INSERT INTO stock_movements (
      retailer_id, product_id, qty_delta, movement_type,
      source_table, source_id, note
    ) VALUES (
      p_retailer_id, p_product_id, p_qty_delta,
      'ADJUSTMENT', 'stock_adjustment_requests', v_request_id,
      p_reason
    )
    RETURNING id INTO v_movement_id;
  END IF;

  INSERT INTO public.stock_adjustment_requests (
    id, retailer_id, product_id, qty_delta, reason,
    status, requested_by, requested_at,
    decided_by, decided_at, decision_note, movement_id
  ) VALUES (
    v_request_id, p_retailer_id, p_product_id, p_qty_delta, p_reason,
    CASE WHEN v_apply_now THEN 'APPROVED' ELSE 'PENDING' END,
    v_caller, now(),
    CASE WHEN v_apply_now THEN v_caller ELSE NULL END,
    CASE WHEN v_apply_now THEN now()    ELSE NULL END,
    CASE WHEN v_apply_now THEN 'Auto-approved' ELSE NULL END,
    v_movement_id
  );

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_adjustment(UUID, UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_adjustment(UUID, UUID, INTEGER, TEXT) TO authenticated;

-- ============================================================================
-- 2) D2: no direct writes on the ledger, for anyone (RPCs only)
-- ============================================================================

DROP POLICY IF EXISTS stock_movements_insert ON public.stock_movements;
DROP POLICY IF EXISTS stock_movements_delete ON public.stock_movements;
