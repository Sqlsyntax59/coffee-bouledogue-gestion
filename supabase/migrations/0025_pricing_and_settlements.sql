-- Migration 0025: prices per depot, frozen sale prices, settlements at restock (BIZ-03)
--
-- Specification: docs/beta-next/PRICING-SPEC.md (decisions of the owner, 2026-11-25).
--   * consignment model: the depot pays, at each restock, what it sold since the previous one;
--   * prices are HT, set per depot (default price per product + per-depot exceptions);
--   * the price is frozen on each sold line when the sale is declared;
--   * sales declared before prices existed are valued at the current price, flagged "estimated";
--   * a sales report settled by a restock can no longer be deleted;
--   * retailers never read prices: they only get the rounded value of their own stock.
--
-- NON-DESTRUCTIVE: new tables, functions and triggers only. The existing RPCs
-- (create_sales_report, post_consignment, cancel_consignment, delete_*) are NOT modified:
-- triggers add the pricing side effects in the same transaction.

-- ============================================================================
-- 1) Tables (supplier-only: products / sales_report_items are readable by retailers,
--    so prices must not live in those tables)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.product_prices (
  product_id UUID PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  default_price_ht NUMERIC(12,2) NOT NULL CHECK (default_price_ht >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.retailer_product_prices (
  retailer_id UUID NOT NULL REFERENCES public.retailers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  price_ht NUMERIC(12,2) NOT NULL CHECK (price_ht >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (retailer_id, product_id)
);

-- Price frozen on a sold line (absent = no price existed when the sale was declared)
CREATE TABLE IF NOT EXISTS public.sales_item_prices (
  sales_report_item_id UUID PRIMARY KEY REFERENCES public.sales_report_items(id) ON DELETE CASCADE,
  unit_price_ht NUMERIC(12,2) NOT NULL CHECK (unit_price_ht >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One settlement per posted consignment (restock): what the depot paid at that restock
CREATE TABLE IF NOT EXISTS public.consignment_settlements (
  consignment_id UUID PRIMARY KEY REFERENCES public.consignments(id) ON DELETE CASCADE,
  retailer_id UUID NOT NULL REFERENCES public.retailers(id) ON DELETE CASCADE,
  amount_ht NUMERIC(12,2) NOT NULL DEFAULT 0,
  sales_from TIMESTAMPTZ NULL,          -- previous restock (NULL = first one)
  sales_to TIMESTAMPTZ NOT NULL,        -- this restock
  lines_count INTEGER NOT NULL DEFAULT 0,
  estimated_lines INTEGER NOT NULL DEFAULT 0,  -- valued at the current price (no frozen price)
  unpriced_lines INTEGER NOT NULL DEFAULT 0,   -- no price at all: counted 0 €
  backfilled BOOLEAN NOT NULL DEFAULT false,   -- reconstructed for history by this migration
  voided_at TIMESTAMPTZ NULL,                  -- the consignment was cancelled
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_consignment_settlements_retailer
  ON public.consignment_settlements (retailer_id, sales_to) WHERE voided_at IS NULL;

-- Which restock settled which sales report (explicit link: no timestamp races)
CREATE TABLE IF NOT EXISTS public.sales_report_settlements (
  report_id UUID PRIMARY KEY REFERENCES public.sales_reports(id) ON DELETE CASCADE,
  consignment_id UUID NOT NULL REFERENCES public.consignment_settlements(consignment_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sales_report_settlements_consignment
  ON public.sales_report_settlements (consignment_id);

-- ============================================================================
-- 2) RLS: supplier only. Writes on frozen prices / settlements only via triggers.
-- ============================================================================

ALTER TABLE public.product_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retailer_product_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_item_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consignment_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_report_settlements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.product_prices, public.retailer_product_prices, public.sales_item_prices,
  public.consignment_settlements, public.sales_report_settlements FROM anon;

DROP POLICY IF EXISTS product_prices_supplier ON public.product_prices;
CREATE POLICY product_prices_supplier ON public.product_prices
  FOR ALL TO authenticated
  USING ((SELECT public.is_supplier())) WITH CHECK ((SELECT public.is_supplier()));

DROP POLICY IF EXISTS retailer_product_prices_supplier ON public.retailer_product_prices;
CREATE POLICY retailer_product_prices_supplier ON public.retailer_product_prices
  FOR ALL TO authenticated
  USING ((SELECT public.is_supplier())) WITH CHECK ((SELECT public.is_supplier()));

DROP POLICY IF EXISTS sales_item_prices_supplier_select ON public.sales_item_prices;
CREATE POLICY sales_item_prices_supplier_select ON public.sales_item_prices
  FOR SELECT TO authenticated USING ((SELECT public.is_supplier()));

DROP POLICY IF EXISTS consignment_settlements_supplier_select ON public.consignment_settlements;
CREATE POLICY consignment_settlements_supplier_select ON public.consignment_settlements
  FOR SELECT TO authenticated USING ((SELECT public.is_supplier()));

DROP POLICY IF EXISTS sales_report_settlements_supplier_select ON public.sales_report_settlements;
CREATE POLICY sales_report_settlements_supplier_select ON public.sales_report_settlements
  FOR SELECT TO authenticated USING ((SELECT public.is_supplier()));

-- ============================================================================
-- 3) Internal helpers (not callable by clients)
-- ============================================================================

-- Effective price: depot exception, else default price, else NULL (not priced)
CREATE OR REPLACE FUNCTION public.effective_price_ht(p_retailer_id UUID, p_product_id UUID)
RETURNS NUMERIC
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT price_ht FROM retailer_product_prices WHERE retailer_id = p_retailer_id AND product_id = p_product_id),
    (SELECT default_price_ht FROM product_prices WHERE product_id = p_product_id)
  );
$$;

-- What the depot owes now: declared sales not yet settled by a restock
CREATE OR REPLACE FUNCTION public.compute_due(p_retailer_id UUID)
RETURNS TABLE(amount_ht NUMERIC, sales_from TIMESTAMPTZ, lines_count INTEGER, estimated_lines INTEGER, unpriced_lines INTEGER)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH lines AS (
    SELECT sri.qty_sold,
           sip.unit_price_ht AS frozen,
           effective_price_ht(p_retailer_id, sri.product_id) AS current_price
    FROM sales_reports sr
    JOIN sales_report_items sri ON sri.report_id = sr.id
    LEFT JOIN sales_item_prices sip ON sip.sales_report_item_id = sri.id
    WHERE sr.retailer_id = p_retailer_id
      AND sri.qty_sold > 0
      AND NOT EXISTS (SELECT 1 FROM sales_report_settlements l WHERE l.report_id = sr.id)
  )
  SELECT COALESCE(SUM(qty_sold * COALESCE(frozen, current_price, 0)), 0)::NUMERIC(12,2),
         (SELECT MAX(cs.sales_to) FROM consignment_settlements cs
           WHERE cs.retailer_id = p_retailer_id AND cs.voided_at IS NULL),
         COUNT(*)::INTEGER,
         (COUNT(*) FILTER (WHERE frozen IS NULL AND current_price IS NOT NULL))::INTEGER,
         (COUNT(*) FILTER (WHERE frozen IS NULL AND current_price IS NULL))::INTEGER
  FROM lines;
$$;

REVOKE ALL ON FUNCTION public.effective_price_ht(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.compute_due(UUID) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 4) Triggers
-- ============================================================================

-- 4a) Freeze the effective price on each declared sale line
CREATE OR REPLACE FUNCTION public.trg_freeze_sale_price()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_retailer UUID;
  v_price NUMERIC;
BEGIN
  SELECT retailer_id INTO v_retailer FROM sales_reports WHERE id = NEW.report_id;
  v_price := effective_price_ht(v_retailer, NEW.product_id);
  IF v_price IS NOT NULL THEN
    INSERT INTO sales_item_prices (sales_report_item_id, unit_price_ht)
    VALUES (NEW.id, v_price)
    ON CONFLICT (sales_report_item_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sales_report_items_freeze_price ON public.sales_report_items;
CREATE TRIGGER sales_report_items_freeze_price
  AFTER INSERT ON public.sales_report_items
  FOR EACH ROW EXECUTE FUNCTION public.trg_freeze_sale_price();

-- 4b) Restock = settlement. Posting a consignment settles every unsettled sales report
--     of the depot (links first, amount computed from the links: consistent by
--     construction). Cancelling a posted consignment voids its settlement and the
--     reports become due again. Serialized per depot with an advisory lock.
CREATE OR REPLACE FUNCTION public.trg_consignment_settlement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'POSTED' AND OLD.status IS DISTINCT FROM 'POSTED' THEN
    PERFORM pg_advisory_xact_lock(hashtext('settlement:' || NEW.retailer_id::text));

    INSERT INTO consignment_settlements (consignment_id, retailer_id, sales_from, sales_to)
    VALUES (
      NEW.id,
      NEW.retailer_id,
      (SELECT MAX(sales_to) FROM consignment_settlements
        WHERE retailer_id = NEW.retailer_id AND voided_at IS NULL),
      now()
    )
    ON CONFLICT (consignment_id) DO NOTHING;

    IF FOUND THEN
      INSERT INTO sales_report_settlements (report_id, consignment_id)
      SELECT sr.id, NEW.id
      FROM sales_reports sr
      WHERE sr.retailer_id = NEW.retailer_id
        AND NOT EXISTS (SELECT 1 FROM sales_report_settlements l WHERE l.report_id = sr.id)
      ON CONFLICT (report_id) DO NOTHING;

      UPDATE consignment_settlements cs
      SET amount_ht = x.amount,
          lines_count = x.lines,
          estimated_lines = x.estimated,
          unpriced_lines = x.unpriced
      FROM (
        SELECT COALESCE(SUM(sri.qty_sold * COALESCE(sip.unit_price_ht, effective_price_ht(NEW.retailer_id, sri.product_id), 0)), 0)::NUMERIC(12,2) AS amount,
               COUNT(*)::INTEGER AS lines,
               (COUNT(*) FILTER (WHERE sip.unit_price_ht IS NULL AND effective_price_ht(NEW.retailer_id, sri.product_id) IS NOT NULL))::INTEGER AS estimated,
               (COUNT(*) FILTER (WHERE sip.unit_price_ht IS NULL AND effective_price_ht(NEW.retailer_id, sri.product_id) IS NULL))::INTEGER AS unpriced
        FROM sales_report_settlements l
        JOIN sales_report_items sri ON sri.report_id = l.report_id AND sri.qty_sold > 0
        LEFT JOIN sales_item_prices sip ON sip.sales_report_item_id = sri.id
        WHERE l.consignment_id = NEW.id
      ) x
      WHERE cs.consignment_id = NEW.id;
    END IF;

  ELSIF NEW.status = 'CANCELLED' AND OLD.status = 'POSTED' THEN
    PERFORM pg_advisory_xact_lock(hashtext('settlement:' || NEW.retailer_id::text));
    UPDATE consignment_settlements SET voided_at = now()
    WHERE consignment_id = NEW.id AND voided_at IS NULL;
    DELETE FROM sales_report_settlements WHERE consignment_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS consignments_settlement ON public.consignments;
CREATE TRIGGER consignments_settlement
  AFTER UPDATE OF status ON public.consignments
  FOR EACH ROW EXECUTE FUNCTION public.trg_consignment_settlement();

-- 4c) A settled sales report (or one of its lines) can no longer be deleted
CREATE OR REPLACE FUNCTION public.trg_block_settled_report_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_report UUID;
BEGIN
  -- separate statements: OLD.report_id only exists on sales_report_items
  IF TG_TABLE_NAME = 'sales_reports' THEN
    v_report := OLD.id;
  ELSE
    v_report := OLD.report_id;
  END IF;

  IF EXISTS (SELECT 1 FROM sales_report_settlements WHERE report_id = v_report) THEN
    RAISE EXCEPTION 'Ce rapport a déjà été réglé lors d''un réassort : il ne peut plus être supprimé.';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS sales_reports_block_settled_delete ON public.sales_reports;
CREATE TRIGGER sales_reports_block_settled_delete
  BEFORE DELETE ON public.sales_reports
  FOR EACH ROW EXECUTE FUNCTION public.trg_block_settled_report_delete();

DROP TRIGGER IF EXISTS sales_report_items_block_settled_delete ON public.sales_report_items;
CREATE TRIGGER sales_report_items_block_settled_delete
  BEFORE DELETE ON public.sales_report_items
  FOR EACH ROW EXECUTE FUNCTION public.trg_block_settled_report_delete();

REVOKE ALL ON FUNCTION public.trg_freeze_sale_price() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_consignment_settlement() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_block_settled_report_delete() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 5) RPCs
-- ============================================================================

-- Supplier: money position of every depot
CREATE OR REPLACE FUNCTION public.supplier_financials()
RETURNS TABLE(
  retailer_id UUID,
  stock_value_ht NUMERIC,          -- potential payments if the whole stock is sold
  unpriced_in_stock INTEGER,       -- products in stock without any price
  due_ht NUMERIC,                  -- to collect at the next restock
  due_since TIMESTAMPTZ,           -- last restock (NULL = never settled)
  due_estimated_lines INTEGER,
  due_unpriced_lines INTEGER,
  last_restock_at TIMESTAMPTZ,
  collected_month_ht NUMERIC       -- settled at restocks this calendar month
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_supplier() THEN
    RAISE EXCEPTION 'Access denied: only supplier can read financials';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    COALESCE((
      SELECT SUM(s.qty_on_hand * COALESCE(effective_price_ht(r.id, s.product_id), 0))
      FROM vw_current_stock s WHERE s.retailer_id = r.id AND s.qty_on_hand > 0
    ), 0)::NUMERIC(12,2),
    (SELECT COUNT(*)::INTEGER FROM vw_current_stock s
      WHERE s.retailer_id = r.id AND s.qty_on_hand > 0 AND effective_price_ht(r.id, s.product_id) IS NULL),
    d.amount_ht,
    d.sales_from,
    d.estimated_lines,
    d.unpriced_lines,
    (SELECT MAX(c.posted_at) FROM consignments c WHERE c.retailer_id = r.id AND c.status = 'POSTED'),
    COALESCE((
      SELECT SUM(cs.amount_ht) FROM consignment_settlements cs
      WHERE cs.retailer_id = r.id AND cs.voided_at IS NULL AND NOT cs.backfilled
        AND cs.sales_to >= date_trunc('month', now())
    ), 0)::NUMERIC(12,2)
  FROM retailers r
  CROSS JOIN LATERAL compute_due(r.id) d;
END;
$$;

-- Supplier: suggested restock = what was sold since the last restock, per product
CREATE OR REPLACE FUNCTION public.suggested_restock(p_retailer_id UUID)
RETURNS TABLE(product_id UUID, qty_sold INTEGER, unit_price_ht NUMERIC, amount_ht NUMERIC, estimated BOOLEAN, unpriced BOOLEAN)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_supplier() THEN
    RAISE EXCEPTION 'Access denied: only supplier can read suggested restock';
  END IF;

  RETURN QUERY
  SELECT
    sri.product_id,
    SUM(sri.qty_sold)::INTEGER,
    effective_price_ht(p_retailer_id, sri.product_id),
    SUM(sri.qty_sold * COALESCE(sip.unit_price_ht, effective_price_ht(p_retailer_id, sri.product_id), 0))::NUMERIC(12,2),
    BOOL_OR(sip.unit_price_ht IS NULL AND effective_price_ht(p_retailer_id, sri.product_id) IS NOT NULL),
    BOOL_OR(sip.unit_price_ht IS NULL AND effective_price_ht(p_retailer_id, sri.product_id) IS NULL)
  FROM sales_reports sr
  JOIN sales_report_items sri ON sri.report_id = sr.id
  LEFT JOIN sales_item_prices sip ON sip.sales_report_item_id = sri.id
  WHERE sr.retailer_id = p_retailer_id
    AND sri.qty_sold > 0
    AND NOT EXISTS (SELECT 1 FROM sales_report_settlements l WHERE l.report_id = sr.id)
  GROUP BY sri.product_id;
END;
$$;

-- Retailer: rounded value of its own stock (never prices, never per product)
CREATE OR REPLACE FUNCTION public.my_stock_value()
RETURNS NUMERIC
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_retailer UUID := my_retailer_id();
  v_value NUMERIC;
BEGIN
  IF v_retailer IS NULL THEN
    RAISE EXCEPTION 'Access denied: retailer only';
  END IF;

  SELECT COALESCE(SUM(s.qty_on_hand * COALESCE(effective_price_ht(v_retailer, s.product_id), 0)), 0)
  INTO v_value
  FROM vw_current_stock s
  WHERE s.retailer_id = v_retailer AND s.qty_on_hand > 0;

  RETURN ROUND(v_value / 10) * 10;
END;
$$;

REVOKE ALL ON FUNCTION public.supplier_financials() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.suggested_restock(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_stock_value() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.supplier_financials() TO authenticated;
GRANT EXECUTE ON FUNCTION public.suggested_restock(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_stock_value() TO authenticated;

-- ============================================================================
-- 6) History backfill (existing databases only; no-op on an empty database).
--    Each posted consignment becomes a settlement of the reports submitted
--    before it. Amounts are unknown (no prices yet): 0 €, flagged `backfilled`,
--    excluded from "collected" KPIs. Sales after the last restock remain due.
-- ============================================================================

INSERT INTO public.consignment_settlements (consignment_id, retailer_id, sales_from, sales_to, backfilled)
SELECT c.id,
       c.retailer_id,
       LAG(c.posted_at) OVER (PARTITION BY c.retailer_id ORDER BY c.posted_at),
       c.posted_at,
       true
FROM public.consignments c
WHERE c.status = 'POSTED' AND c.posted_at IS NOT NULL
ON CONFLICT (consignment_id) DO NOTHING;

INSERT INTO public.sales_report_settlements (report_id, consignment_id)
SELECT sr.id, first_restock.id
FROM public.sales_reports sr
CROSS JOIN LATERAL (
  SELECT c.id FROM public.consignments c
  WHERE c.retailer_id = sr.retailer_id AND c.status = 'POSTED' AND c.posted_at >= sr.submitted_at
  ORDER BY c.posted_at ASC
  LIMIT 1
) first_restock
ON CONFLICT (report_id) DO NOTHING;
