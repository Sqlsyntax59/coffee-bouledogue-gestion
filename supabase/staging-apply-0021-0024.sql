-- ============================================================================
-- Depot Supervision 1.4.0-beta.1 : migrations 0021 a 0024 en un seul fichier
-- A coller dans Supabase > SQL Editor du projet de STAGING (jamais directement en production).
-- Genere a partir de supabase/migrations/*.sql : ne pas modifier a la main.
-- Une seule transaction : si une instruction echoue, rien n'est applique.
-- Aucune table, colonne ni donnee n'est supprimee ou modifiee.
-- Prerequis : migrations 0001 a 0020 deja appliquees. Voir docs/beta-next/APPLY-MIGRATIONS.md
-- ============================================================================

BEGIN;

-- >>>>>>>>>> 0021_secure_create_consignment.sql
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

-- >>>>>>>>>> 0022_cancel_consignment_stock_guard.sql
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

-- >>>>>>>>>> 0023_delete_retailer_atomic.sql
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

-- >>>>>>>>>> 0024_revoke_anon_execute_remaining_rpcs.sql
-- Migration 0024: remove anonymous EXECUTE on the remaining SECURITY DEFINER RPCs
--
-- Found by the migration test suite (scripts/migration-tests.ts): after 0021,
-- statement_lines and ledger_statement_lines were still executable by `anon`
-- through the implicit PUBLIC grant. Both guard internally (is_supplier /
-- my_retailer_id), so this is defense in depth, not an exploitable hole.
--
-- is_supplier() and my_retailer_id() intentionally stay executable: RLS policies
-- call them and they return false/NULL for an anonymous caller.
--
-- Also stops future functions created in schema public from being executable by
-- anon by default.
--
-- NON-DESTRUCTIVE: privileges only; no table, function body or data is modified.

REVOKE ALL ON FUNCTION public.statement_lines(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ledger_statement_lines(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.statement_lines(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ledger_statement_lines(UUID, TEXT) TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;

COMMIT;
