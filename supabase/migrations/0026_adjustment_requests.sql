-- Migration 0026: BIZ-02 — Adjustment requests with supplier approval workflow
--
-- Decisions applied (validated by owner 2026-11-25):
--   D1: Negative adjustments (casse/perte) by retailer → auto-approved immediately
--   D2: Remove direct INSERT/DELETE on stock_movements for authenticated users
--   D3: Email notification to supplier on PENDING request (handled by application layer)
--   D4: sale deletion as cancellation movement → out of scope, future
--   D5: No ceiling for negative adjustments → evaluate later with real data
--
-- NON-DESTRUCTIVE for existing data: no table/column drops, no data changes.
-- create_adjustment is redirected (not dropped) to maintain backwards compatibility.
-- Idempotent: CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE FUNCTION.

-- ============================================================================
-- 1) Table: stock_adjustment_requests
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.stock_adjustment_requests (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_id     UUID        NOT NULL REFERENCES public.retailers(id) ON DELETE CASCADE,
  product_id      UUID        NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  qty_delta       INTEGER     NOT NULL CHECK (qty_delta <> 0),
  reason          TEXT        NOT NULL CHECK (length(trim(reason)) > 0),
  status          TEXT        NOT NULL DEFAULT 'PENDING'
                              CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
  requested_by    UUID        NOT NULL REFERENCES auth.users(id),
  requested_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by      UUID        REFERENCES auth.users(id),
  decided_at      TIMESTAMPTZ,
  decision_note   TEXT,
  movement_id     UUID        REFERENCES public.stock_movements(id)
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_sar_retailer_status
  ON public.stock_adjustment_requests(retailer_id, status);
CREATE INDEX IF NOT EXISTS idx_sar_status
  ON public.stock_adjustment_requests(status);

-- ============================================================================
-- 2) RLS on stock_adjustment_requests
-- ============================================================================

ALTER TABLE public.stock_adjustment_requests ENABLE ROW LEVEL SECURITY;

-- Supplier reads all requests
DROP POLICY IF EXISTS "supplier reads all adjustment requests" ON public.stock_adjustment_requests;
CREATE POLICY "supplier reads all adjustment requests"
  ON public.stock_adjustment_requests FOR SELECT
  USING (is_supplier());

-- Retailer reads own requests only
DROP POLICY IF EXISTS "retailer reads own adjustment requests" ON public.stock_adjustment_requests;
CREATE POLICY "retailer reads own adjustment requests"
  ON public.stock_adjustment_requests FOR SELECT
  USING (retailer_id = my_retailer_id());

-- NO direct INSERT/UPDATE/DELETE for anyone: all writes go through RPCs (SECURITY DEFINER)

-- ============================================================================
-- 3) RPC: request_adjustment
--    - Supplier: applies immediately (auto-approved), records request as APPROVED
--    - Retailer, qty_delta < 0 (loss/breakage, D1): applies immediately, records as APPROVED
--    - Retailer, qty_delta > 0 (stock increase): creates PENDING request, no movement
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
  v_request_id    UUID;
  v_apply_now     BOOLEAN;
BEGIN
  -- Guards
  IF p_qty_delta = 0 THEN
    RAISE EXCEPTION 'qty_delta cannot be zero';
  END IF;
  IF trim(p_reason) = '' OR p_reason IS NULL THEN
    RAISE EXCEPTION 'reason is required';
  END IF;

  v_caller      := auth.uid();
  v_is_supplier := is_supplier();
  v_my_retailer := my_retailer_id();

  -- Authorization
  IF NOT v_is_supplier THEN
    IF v_my_retailer IS NULL OR v_my_retailer <> p_retailer_id THEN
      RAISE EXCEPTION 'Access denied: retailer mismatch or not authenticated';
    END IF;
  END IF;

  -- Advisory lock per retailer (same pattern as other RPCs)
  PERFORM pg_advisory_xact_lock(('x' || encode(p_retailer_id::text::bytea, 'hex'))::bit(64)::bigint);

  -- Determine whether to apply the movement now
  -- Supplier: always immediate | Retailer negative (D1): immediate | Retailer positive: PENDING
  v_apply_now := v_is_supplier OR p_qty_delta < 0;

  IF v_apply_now THEN
    -- Check stock won't go negative
    SELECT COALESCE(SUM(qty_delta), 0) INTO v_current_stock
    FROM stock_movements
    WHERE retailer_id = p_retailer_id AND product_id = p_product_id;

    IF v_current_stock + p_qty_delta < 0 THEN
      RAISE EXCEPTION 'Insufficient stock: current=%, delta=%, result=%',
        v_current_stock, p_qty_delta, v_current_stock + p_qty_delta;
    END IF;

    -- Insert movement; we'll link movement_id after getting request id
    INSERT INTO stock_movements (
      retailer_id, product_id, qty_delta, movement_type,
      source_table, source_id, note
    ) VALUES (
      p_retailer_id, p_product_id, p_qty_delta,
      'ADJUSTMENT', 'stock_adjustment_requests', NULL,  -- source_id patched below
      p_reason
    )
    RETURNING id INTO v_movement_id;
  END IF;

  -- Insert the request record
  INSERT INTO public.stock_adjustment_requests (
    retailer_id, product_id, qty_delta, reason,
    status, requested_by, requested_at,
    decided_by, decided_at, decision_note, movement_id
  ) VALUES (
    p_retailer_id, p_product_id, p_qty_delta, p_reason,
    CASE WHEN v_apply_now THEN 'APPROVED' ELSE 'PENDING' END,
    v_caller, now(),
    CASE WHEN v_apply_now THEN v_caller ELSE NULL END,
    CASE WHEN v_apply_now THEN now()    ELSE NULL END,
    CASE WHEN v_apply_now THEN 'Auto-approved' ELSE NULL END,
    v_movement_id
  )
  RETURNING id INTO v_request_id;

  -- Patch source_id on the movement now that we have the request id
  IF v_movement_id IS NOT NULL THEN
    UPDATE stock_movements
    SET source_id = v_request_id
    WHERE id = v_movement_id;
  END IF;

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_adjustment(UUID, UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_adjustment(UUID, UUID, INTEGER, TEXT) TO authenticated;

-- ============================================================================
-- 4) RPC: decide_adjustment (supplier only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.decide_adjustment(
  p_request_id UUID,
  p_approve    BOOLEAN,
  p_note       TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_req           RECORD;
  v_current_stock INTEGER;
  v_movement_id   UUID;
BEGIN
  -- Supplier only
  IF NOT is_supplier() THEN
    RAISE EXCEPTION 'Access denied: supplier only';
  END IF;

  -- Lock the request row
  SELECT * INTO v_req
  FROM public.stock_adjustment_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Adjustment request not found: %', p_request_id;
  END IF;

  IF v_req.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Request already decided (status: %)', v_req.status;
  END IF;

  -- Advisory lock per retailer
  PERFORM pg_advisory_xact_lock(('x' || encode(v_req.retailer_id::text::bytea, 'hex'))::bit(64)::bigint);

  IF p_approve THEN
    -- Stock check
    SELECT COALESCE(SUM(qty_delta), 0) INTO v_current_stock
    FROM stock_movements
    WHERE retailer_id = v_req.retailer_id AND product_id = v_req.product_id;

    IF v_current_stock + v_req.qty_delta < 0 THEN
      RAISE EXCEPTION 'Insufficient stock at approval time: current=%, delta=%',
        v_current_stock, v_req.qty_delta;
    END IF;

    -- Insert movement
    INSERT INTO stock_movements (
      retailer_id, product_id, qty_delta, movement_type,
      source_table, source_id, note
    ) VALUES (
      v_req.retailer_id, v_req.product_id, v_req.qty_delta,
      'ADJUSTMENT', 'stock_adjustment_requests', p_request_id,
      COALESCE(v_req.reason, 'Ajustement approuvé')
    )
    RETURNING id INTO v_movement_id;

    UPDATE public.stock_adjustment_requests
    SET status        = 'APPROVED',
        decided_by    = auth.uid(),
        decided_at    = now(),
        decision_note = p_note,
        movement_id   = v_movement_id
    WHERE id = p_request_id;
  ELSE
    -- Reject
    UPDATE public.stock_adjustment_requests
    SET status        = 'REJECTED',
        decided_by    = auth.uid(),
        decided_at    = now(),
        decision_note = p_note
    WHERE id = p_request_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.decide_adjustment(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_adjustment(UUID, BOOLEAN, TEXT) TO authenticated;

-- ============================================================================
-- 5) RPC: cancel_adjustment_request (retailer cancels own PENDING request)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cancel_adjustment_request(
  p_request_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_req RECORD;
BEGIN
  SELECT * INTO v_req
  FROM public.stock_adjustment_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Adjustment request not found: %', p_request_id;
  END IF;

  -- Only the requesting retailer can cancel
  IF v_req.retailer_id <> my_retailer_id() THEN
    RAISE EXCEPTION 'Access denied: not your request';
  END IF;

  IF v_req.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Cannot cancel request with status: %', v_req.status;
  END IF;

  UPDATE public.stock_adjustment_requests
  SET status = 'CANCELLED'
  WHERE id = p_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_adjustment_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_adjustment_request(UUID) TO authenticated;

-- ============================================================================
-- 6) RPC: create_adjustment → redirected to request_adjustment (compatibility)
--    Existing signature returns UUID — we keep that to avoid type-change error.
-- ============================================================================

-- Drop old version first (return type differs from request_adjustment's UUID)
DROP FUNCTION IF EXISTS public.create_adjustment(UUID, UUID, INTEGER, TEXT);

CREATE OR REPLACE FUNCTION public.create_adjustment(
  p_retailer_id UUID,
  p_product_id  UUID,
  p_qty_delta   INTEGER,
  p_reason      TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
BEGIN
  RETURN public.request_adjustment(p_retailer_id, p_product_id, p_qty_delta, p_reason);
END;
$$;

REVOKE ALL ON FUNCTION public.create_adjustment(UUID, UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_adjustment(UUID, UUID, INTEGER, TEXT) TO authenticated;

-- ============================================================================
-- 7) D2: Remove direct INSERT/DELETE on stock_movements for authenticated users
--    Only SECURITY DEFINER RPCs write to the ledger.
-- ============================================================================

DROP POLICY IF EXISTS "authenticated insert stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "supplier insert stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "authenticated delete stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "supplier delete stock_movements" ON public.stock_movements;

-- ============================================================================
-- 8) Helper RPC: my_pending_adjustment_requests (retailer reads own pending)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.my_adjustment_requests()
RETURNS TABLE (
  id            UUID,
  product_id    UUID,
  qty_delta     INTEGER,
  reason        TEXT,
  status        TEXT,
  requested_at  TIMESTAMPTZ,
  decided_at    TIMESTAMPTZ,
  decision_note TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_retailer_id UUID;
BEGIN
  v_retailer_id := my_retailer_id();
  IF v_retailer_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated as retailer';
  END IF;

  RETURN QUERY
  SELECT
    r.id, r.product_id, r.qty_delta, r.reason,
    r.status, r.requested_at, r.decided_at, r.decision_note
  FROM public.stock_adjustment_requests r
  WHERE r.retailer_id = v_retailer_id
  ORDER BY r.requested_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.my_adjustment_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_adjustment_requests() TO authenticated;

-- ============================================================================
-- 9) Helper RPC: pending_adjustment_requests (supplier reads all PENDING)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.pending_adjustment_requests()
RETURNS TABLE (
  id            UUID,
  retailer_id   UUID,
  retailer_name TEXT,
  product_id    UUID,
  product_name  TEXT,
  product_sku   TEXT,
  qty_delta     INTEGER,
  reason        TEXT,
  requested_at  TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  IF NOT is_supplier() THEN
    RAISE EXCEPTION 'Access denied: supplier only';
  END IF;

  RETURN QUERY
  SELECT
    r.id, r.retailer_id, ret.name AS retailer_name,
    r.product_id, p.name AS product_name, p.sku AS product_sku,
    r.qty_delta, r.reason, r.requested_at
  FROM public.stock_adjustment_requests r
  JOIN public.retailers ret ON ret.id = r.retailer_id
  JOIN public.products   p   ON p.id  = r.product_id
  WHERE r.status = 'PENDING'
  ORDER BY r.requested_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.pending_adjustment_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pending_adjustment_requests() TO authenticated;
