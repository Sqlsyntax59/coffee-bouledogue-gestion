-- Migration 0021: secure create_consignment (audit finding SEC-RPC-01)
--
-- Problem: create_consignment (0020) is SECURITY DEFINER, has no is_supplier()
-- guard, and PostgreSQL grants EXECUTE to PUBLIC by default. Any caller with the
-- anon/authenticated key could create consignments for any retailer.
--
-- This migration is NON-DESTRUCTIVE: it replaces one function body and adjusts
-- EXECUTE privileges. No table or data is modified.
-- Review and apply manually (not applied automatically by this repository).

CREATE OR REPLACE FUNCTION public.create_consignment(
  p_retailer_id UUID,
  p_delivered_at TIMESTAMPTZ,
  p_note TEXT,
  p_items JSONB
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_consignment_id UUID;
  v_item JSONB;
  v_qty INTEGER;
BEGIN
  -- Guard: only the supplier (admin) can create consignments
  IF NOT is_supplier() THEN
    RAISE EXCEPTION 'Access denied: only supplier can create consignments';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'p_items must be a non-empty JSON array';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM retailers WHERE id = p_retailer_id) THEN
    RAISE EXCEPTION 'Retailer not found: %', p_retailer_id;
  END IF;

  INSERT INTO consignments (retailer_id, delivered_at, note)
  VALUES (p_retailer_id, p_delivered_at, p_note)
  RETURNING id INTO v_consignment_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'qty_delivered')::INTEGER;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'qty_delivered must be > 0';
    END IF;

    INSERT INTO consignment_items (consignment_id, product_id, qty_delivered)
    VALUES (v_consignment_id, (v_item->>'product_id')::UUID, v_qty);
  END LOOP;

  RETURN v_consignment_id;
END;
$$;

-- Privileges: remove implicit PUBLIC/anon execution, keep authenticated
-- (the function now enforces is_supplier() itself).
REVOKE ALL ON FUNCTION public.create_consignment(UUID, TIMESTAMPTZ, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_consignment(UUID, TIMESTAMPTZ, TEXT, JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_consignment(UUID, TIMESTAMPTZ, TEXT, JSONB) TO authenticated;

-- Defense in depth: the other ledger RPCs already guard internally, but they
-- are also executable by anon through the implicit PUBLIC grant.
REVOKE ALL ON FUNCTION public.post_consignment(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_consignment(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_sales_report(UUID, DATE, DATE, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_adjustment(UUID, UUID, INTEGER, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_my_sales_report(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_sales_report(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_consignment(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_consignment(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_sales_report(UUID, DATE, DATE, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_adjustment(UUID, UUID, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_sales_report(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_sales_report(UUID) TO authenticated;
