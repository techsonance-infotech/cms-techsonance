-- Compensatory Off (Comp-Off) Requests & Expiry table
CREATE TABLE IF NOT EXISTS public.comp_off_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  employee_id BIGINT NOT NULL,
  worked_date DATE NOT NULL,
  days NUMERIC(3, 1) NOT NULL DEFAULT 1.0 CHECK (days IN (0.5, 1.0)),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'used', 'expired')),
  expires_at DATE NOT NULL,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comp_off_tenant_emp ON public.comp_off_requests (tenant_id, employee_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_comp_off_unique_worked_date
  ON public.comp_off_requests (tenant_id, employee_id, worked_date)
  WHERE status <> 'rejected';

ALTER TABLE public.comp_off_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "comp_off_requests_tenant_isolation" ON public.comp_off_requests;
CREATE POLICY "comp_off_requests_tenant_isolation"
  ON public.comp_off_requests
  FOR ALL
  USING (true)
  WITH CHECK (true);

