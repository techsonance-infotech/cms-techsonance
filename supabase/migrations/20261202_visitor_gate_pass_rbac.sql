-- Migration: Visitor Gate Pass Management System with RBAC, Policies, and Audit Logs
-- Created: 2026-12-02

BEGIN;

-- 1. Extend visitors directory (VisitorDetails)
ALTER TABLE public.visitors
  ADD COLUMN IF NOT EXISTS id_proof_type VARCHAR(80),
  ADD COLUMN IF NOT EXISTS id_verification_status VARCHAR(50) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Allow visitors without email (phone-based or walk-in visitors)
ALTER TABLE public.visitors
  ALTER COLUMN email DROP NOT NULL;

-- 2. Extend visitor_passes (VisitorInvitation + VisitorPass + VisitorApproval)
ALTER TABLE public.visitor_passes
  ADD COLUMN IF NOT EXISTS pass_number VARCHAR(64) UNIQUE,
  ADD COLUMN IF NOT EXISTS visitor_type VARCHAR(100) NOT NULL DEFAULT 'Client / Business Meeting',
  ADD COLUMN IF NOT EXISTS host_employee_id BIGINT REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS host_department VARCHAR(150),
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS visitor_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS additional_visitors JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS vehicle_number VARCHAR(60),
  ADD COLUMN IF NOT EXISTS id_proof_type VARCHAR(80),
  ADD COLUMN IF NOT EXISTS id_verification_status VARCHAR(50) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS is_walk_in BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approval_remarks TEXT,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS check_in_gate VARCHAR(100),
  ADD COLUMN IF NOT EXISTS check_in_remarks TEXT,
  ADD COLUMN IF NOT EXISTS check_out_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS check_out_gate VARCHAR(100),
  ADD COLUMN IF NOT EXISTS check_out_remarks TEXT;

CREATE INDEX IF NOT EXISTS idx_vp_pass_number ON public.visitor_passes(pass_number);
CREATE INDEX IF NOT EXISTS idx_vp_qr_token ON public.visitor_passes(qr_code_token);
CREATE INDEX IF NOT EXISTS idx_vp_host_id ON public.visitor_passes(host_id);
CREATE INDEX IF NOT EXISTS idx_vp_status_sched ON public.visitor_passes(tenant_id, status, scheduled_start);

-- 3. Visitor Policies & Configurable Categories per Tenant
CREATE TABLE IF NOT EXISTS public.visitor_policies (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  allowed_categories JSONB NOT NULL DEFAULT '["Client / Business Meeting","Interview Candidate","Vendor / Supplier","Contractor / Service Provider","Personal Visitor","Official Visitor","Other"]'::jsonb,
  require_approval BOOLEAN NOT NULL DEFAULT TRUE,
  prevent_self_approval BOOLEAN NOT NULL DEFAULT TRUE,
  entry_window_before_minutes INTEGER NOT NULL DEFAULT 30,
  entry_window_after_minutes INTEGER NOT NULL DEFAULT 120,
  max_visit_duration_hours INTEGER NOT NULL DEFAULT 12,
  allow_walk_in BOOLEAN NOT NULL DEFAULT TRUE,
  require_walk_in_host_approval BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.visitor_policies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant isolation for visitor_policies" ON public.visitor_policies;
CREATE POLICY "Tenant isolation for visitor_policies" ON public.visitor_policies
  USING (tenant_id = (SELECT tenant_id FROM public.users WHERE id = auth.uid()));

-- 4. Immutable Visitor Visit & Security Audit Logs (VisitorVisitLog)
CREATE TABLE IF NOT EXISTS public.visitor_visit_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  pass_id UUID NOT NULL REFERENCES public.visitor_passes(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  previous_status VARCHAR(60),
  new_status VARCHAR(60),
  gate_location VARCHAR(100),
  remarks TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vvl_tenant_pass ON public.visitor_visit_logs(tenant_id, pass_id, created_at DESC);

ALTER TABLE public.visitor_visit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tenant isolation for visitor_visit_logs" ON public.visitor_visit_logs;
CREATE POLICY "Tenant isolation for visitor_visit_logs" ON public.visitor_visit_logs
  USING (tenant_id = (SELECT tenant_id FROM public.users WHERE id = auth.uid()));

COMMIT;

