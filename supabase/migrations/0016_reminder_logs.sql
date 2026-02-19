-- Migration 0016: reminder_logs table for monthly missing-report reminders
-- Idempotence via UNIQUE(retailer_id, period, reminder_type)
-- System-owned: no retailer write access, supplier SELECT only
-- Date: 2026-02-19

CREATE TABLE IF NOT EXISTS reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_id UUID NOT NULL REFERENCES retailers(id) ON DELETE CASCADE,
  period TEXT NOT NULL,               -- YYYY-MM format
  reminder_type TEXT NOT NULL DEFAULT 'MONTHLY_MISSING_REPORT',
  status TEXT NOT NULL DEFAULT 'SENT', -- SENT / DRY_RUN / FAILED
  error TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Idempotence gate: one reminder per retailer per period per type
ALTER TABLE reminder_logs
  ADD CONSTRAINT reminder_logs_unique_delivery
  UNIQUE (retailer_id, period, reminder_type);

-- Lookup indexes
CREATE INDEX idx_reminder_logs_period ON reminder_logs (period);
CREATE INDEX idx_reminder_logs_retailer_period ON reminder_logs (retailer_id, period);

-- RLS
ALTER TABLE reminder_logs ENABLE ROW LEVEL SECURITY;

-- Supplier/admin can read all logs
CREATE POLICY reminder_logs_select
  ON reminder_logs FOR SELECT
  TO authenticated
  USING (is_supplier());

-- No INSERT/UPDATE/DELETE for authenticated users (system-owned via service_role)
-- Service role bypasses RLS, so cron route can INSERT freely.
