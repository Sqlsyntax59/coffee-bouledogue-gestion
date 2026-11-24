-- Migration 0022: cancel_consignment must not drive stock negative (audit BIZ-01)
--
-- Problem: cancelling a POSTED consignment inserted reversal movements without
-- checking the remaining stock. If the retailer had already declared sales on
-- that stock, cancellation made stock negative and corrupted exports.
--
-- Fix: take the same per-retailer advisory lock as create_sales_report /
-- create_adjustment, and refuse the cancellation when any reversal would make
-- a product's stock negative.
--
-- NON-DESTRUCTIVE: replaces one function body; no table or data is modified.
-- Existing behaviour is unchanged when stock is sufficient.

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
  v_current_stock BIGINT;
BEGIN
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

  IF v_current_status = 'POSTED' THEN
    -- Serialize stock operations for this retailer
    PERFORM pg_advisory_xact_lock(hashtext(v_retailer_id::text));

    FOR v_item IN
      SELECT product_id, qty_delivered
      FROM consignment_items
      WHERE consignment_id = p_consignment_id
    LOOP
      SELECT COALESCE(SUM(qty_delta), 0) INTO v_current_stock
      FROM stock_movements
      WHERE retailer_id = v_retailer_id AND product_id = v_item.product_id;

      IF v_current_stock - v_item.qty_delivered < 0 THEN
        RAISE EXCEPTION 'Cannot cancel: product % would have negative stock (current=%, delivered=%). Reverse the related sales or adjust first.',
          v_item.product_id, v_current_stock, v_item.qty_delivered;
      END IF;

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

  UPDATE consignments
  SET status = 'CANCELLED', cancelled_at = now(), cancel_reason = p_reason
  WHERE id = p_consignment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_consignment(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_consignment(UUID, TEXT) TO authenticated;
