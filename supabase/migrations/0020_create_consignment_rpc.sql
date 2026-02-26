-- Atomic consignment creation: single transaction for consignment + items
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
BEGIN
  -- Insert consignment header
  INSERT INTO consignments (retailer_id, delivered_at, note)
  VALUES (p_retailer_id, p_delivered_at, p_note)
  RETURNING id INTO v_consignment_id;

  -- Insert all items in the same transaction
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO consignment_items (consignment_id, product_id, qty_delivered)
    VALUES (
      v_consignment_id,
      (v_item->>'product_id')::UUID,
      (v_item->>'qty_delivered')::INTEGER
    );
  END LOOP;

  RETURN v_consignment_id;
END;
$$;
