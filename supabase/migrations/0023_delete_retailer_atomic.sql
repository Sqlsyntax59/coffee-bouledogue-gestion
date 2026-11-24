-- Migration 0023: atomic retailer deletion (audit ARCH-02)
--
-- Problem: /api/admin/delete-retailer checked for business data, deleted the
-- profile and the Auth user, then the retailer, in separate requests. A failure
-- on the last step lost the retailer's access while keeping the retailer, and a
-- consignment created between the checks and the delete went unnoticed.
--
-- Fix: one transaction that takes the per-retailer advisory lock, re-checks for
-- business data, deletes the profile and the retailer, and returns the linked
-- Auth user id. The API route deletes the Auth user afterwards (a failure there
-- leaves a harmless orphan Auth user without profile, never a retailer without
-- access).
--
-- Only the service role (the API route) may execute it.
-- NON-DESTRUCTIVE: creates one function; no table or data is modified.

CREATE OR REPLACE FUNCTION public.delete_retailer_if_empty(p_retailer_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_retailer_id::text));

  IF NOT EXISTS (SELECT 1 FROM retailers WHERE id = p_retailer_id) THEN
    RAISE EXCEPTION 'RETAILER_NOT_FOUND';
  END IF;
  IF EXISTS (SELECT 1 FROM consignments WHERE retailer_id = p_retailer_id) THEN
    RAISE EXCEPTION 'HAS_CONSIGNMENTS';
  END IF;
  IF EXISTS (SELECT 1 FROM stock_movements WHERE retailer_id = p_retailer_id) THEN
    RAISE EXCEPTION 'HAS_STOCK_MOVEMENTS';
  END IF;
  IF EXISTS (SELECT 1 FROM sales_reports WHERE retailer_id = p_retailer_id) THEN
    RAISE EXCEPTION 'HAS_SALES_REPORTS';
  END IF;

  SELECT user_id INTO v_user_id
  FROM profiles
  WHERE retailer_id = p_retailer_id AND role = 'retailer'
  LIMIT 1;

  DELETE FROM profiles WHERE retailer_id = p_retailer_id AND role = 'retailer';
  DELETE FROM retailers WHERE id = p_retailer_id;

  RETURN v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_retailer_if_empty(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_retailer_if_empty(UUID) TO service_role;
