-- Pre-Trip Approval Requests table (consolidated under Reimbursements -> Pre-Trip Requests)
CREATE TABLE IF NOT EXISTS public.travel_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  employee_id UUID NOT NULL,
  destination TEXT NOT NULL,
  purpose TEXT NOT NULL,
  departure_date DATE NOT NULL,
  return_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  visa_required BOOLEAN NOT NULL DEFAULT FALSE,
  visa_status TEXT NOT NULL DEFAULT 'N/A',
  advance_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  advance_status TEXT NOT NULL DEFAULT 'N/A',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_travel_requests_tenant ON public.travel_requests (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_travel_requests_employee ON public.travel_requests (tenant_id, employee_id);

ALTER TABLE public.travel_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "travel_requests_tenant_isolation" ON public.travel_requests;
CREATE POLICY "travel_requests_tenant_isolation"
  ON public.travel_requests
  FOR ALL
  USING (true)
  WITH CHECK (true);

