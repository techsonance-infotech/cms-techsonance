-- Migration: Document Vault Requirements, Version History, Legal Hold & Integrity Tracking
-- Created: 2026-12-08

BEGIN;

-- 1. Extend document_categories for Admin-managed mandatory/optional requirements
ALTER TABLE public.document_categories
  ADD COLUMN IF NOT EXISTS is_required BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 2. Extend employee_documents for version history, legal hold & file integrity tracking
ALTER TABLE public.employee_documents
  ADD COLUMN IF NOT EXISTS category_id BIGINT REFERENCES public.document_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS document_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS verification_status VARCHAR(30) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS verified_by BIGINT,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expiry_date DATE,
  ADD COLUMN IF NOT EXISTS is_legal_hold BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS integrity_verified BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS current_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS version_history JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_emp_docs_tenant_emp
  ON public.employee_documents(tenant_id, employee_id);

CREATE INDEX IF NOT EXISTS idx_emp_docs_status
  ON public.employee_documents(tenant_id, verification_status);

-- 3. Idempotently seed standard onboarding document categories for every tenant
INSERT INTO public.document_categories (tenant_id, name, description, is_required, is_active, sort_order)
SELECT t.id, v.name, v.description, v.is_required, TRUE, v.sort_order
FROM public.tenants t
CROSS JOIN (
  VALUES
    ('Aadhaar Card', 'Government-issued national identity card (front & back)', TRUE, 1),
    ('PAN Card', 'Permanent Account Number or Tax Identification document', TRUE, 2),
    ('Resume / CV', 'Updated resume or curriculum vitae', TRUE, 3),
    ('Educational Certificate', 'Highest degree / diploma marksheets and passing certificates', TRUE, 4),
    ('Experience Certificate', 'Relieving or experience letter from previous employer (if applicable)', FALSE, 5),
    ('Address Proof', 'Current residential address verification document', TRUE, 6),
    ('Bank Passbook / Cancelled Cheque', 'Bank account proof for salary disbursement', TRUE, 7)
) AS v(name, description, is_required, sort_order)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_categories dc
  WHERE dc.tenant_id = t.id
    AND LOWER(dc.name) = LOWER(v.name)
);

-- 4. Backfill category_id on existing onboarding employee_documents by matching name
UPDATE public.employee_documents ed
SET category_id = dc.id
FROM public.document_categories dc
WHERE ed.tenant_id = dc.tenant_id
  AND ed.category_id IS NULL
  AND LOWER(COALESCE(ed.document_name, ed.name, '')) = LOWER(dc.name);

COMMIT;

