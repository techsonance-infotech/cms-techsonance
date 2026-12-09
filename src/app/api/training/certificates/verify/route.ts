import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError } from '@/server/http/errors';
import { getAdminRouteSupabase, resolveTenantId } from '@/server/supabase/route-helpers';

export const GET = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant credentials required');

  const code = new URL(request.url).searchParams.get('code')?.trim();
  if (!code) {
    throw new BadRequestError('Certificate code is required');
  }

  // 1. Look up certificate by credential_id within tenant
  const { data: cert, error } = await supabase
    .from('certifications')
    .select('*')
    .eq('tenant_id', tenantId)
    .ilike('credential_id', code)
    .maybeSingle();

  if (error || !cert) {
    return NextResponse.json({
      valid: false,
      code,
      message: 'Certificate ID not found or invalid.',
    });
  }

  // 2. Fetch employee + user name
  let recipientName = `Employee #${cert.employee_id}`;
  let department = '';
  let designation = '';
  if (cert.employee_id) {
    const { data: emp } = await supabase
      .from('employees')
      .select('id, user_id, department, designation')
      .eq('id', cert.employee_id)
      .maybeSingle();

    if (emp) {
      department = emp.department || '';
      designation = emp.designation || '';
      if (emp.user_id) {
        const { data: usr } = await supabase
          .from('users')
          .select('first_name, last_name, email')
          .eq('id', emp.user_id)
          .maybeSingle();
        if (usr) {
          recipientName = `${usr.first_name || ''} ${usr.last_name || ''}`.trim() || usr.email || recipientName;
        }
      }
    }
  }

  // 3. Fetch tenant branding
  const { data: settings } = await supabase
    .from('company_settings')
    .select('company_name, logo_url, stamp_url, digital_signature_url, signatory_name, signatory_title')
    .eq('tenant_id', tenantId)
    .limit(1)
    .maybeSingle();

  let ws: any = {};
  try {
    const fs = await import('fs/promises');
    const path = await import('path');
    const raw = await fs.readFile(path.join(process.cwd(), 'src/app/api/workspace-settings/settings.json'), 'utf-8');
    const allWs = JSON.parse(raw);
    ws = allWs[tenantId] || {};
  } catch {}

  const branding = {
    companyName: settings?.company_name || cert.issuing_organization || 'Company',
    logoUrl: settings?.logo_url || ws.logoUrl || null,
    stampUrl: (settings?.stamp_url && settings.stamp_url !== '/branding/tenant-stamp.png' ? settings.stamp_url : null) || ws.stampUrl || null,
    signatureUrl: (settings?.digital_signature_url && settings.digital_signature_url !== '/branding/tenant-signature.png' ? settings.digital_signature_url : null) || ws.digitalSignatureUrl || null,
    signatoryName: settings?.signatory_name || ws.signatoryName || 'Authorized Signatory',
    signatoryTitle: settings?.signatory_title || ws.signatoryTitle || 'HR & L&D Director',
  };

  return NextResponse.json({
    valid: cert.verification_status === 'verified',
    certificate: {
      id: cert.id,
      credentialId: cert.credential_id,
      courseName: cert.name,
      issuingOrganization: cert.issuing_organization,
      issueDate: cert.issue_date,
      expiryDate: cert.expiry_date,
      verificationStatus: cert.verification_status,
      recipientName,
      department,
      designation,
    },
    branding,
  });
}, { requireAuth: true });

