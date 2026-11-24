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
