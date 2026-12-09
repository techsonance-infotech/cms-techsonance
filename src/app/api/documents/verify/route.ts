import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, resolveTenantId } from '@/server/supabase/route-helpers';
import { verifyDocumentSchema } from '@/server/validation/documents';

const ADMIN_ROLES = new Set([
  'admin',
  'super_admin',
  'superadmin',
  'owner',
  'ceo',
  'cto',
  'business_owner',
  'hr_manager',
  'project_manager',
]);

export const PUT = withApiHandler(async (request, context) => {
  const userRole = (context.auth?.user?.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!ADMIN_ROLES.has(userRole)) {
    throw new ForbiddenError('Only Admin or HR Managers can verify or reject documents');
  }

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  const legacyUserId = context.auth?.user.id;
  if (!tenantId || !legacyUserId) throw new BadRequestError('Authorization credentials required');

  const body = await request.json();
  const validated = verifyDocumentSchema.parse({
    ...body,
    id: Number(body.id),
  });

  let profileQuery = supabase
    .from('users')
    .select('id, legacy_user_id')
    .eq('tenant_id', tenantId);

  if (String(legacyUserId).includes('-')) {
    profileQuery = profileQuery.eq('id', legacyUserId);
  } else {
    profileQuery = profileQuery.eq('legacy_user_id', Number(legacyUserId));
  }

  const { data: userProfile, error: profileErr } = await profileQuery.single();
  if (profileErr || !userProfile) throw new BadRequestError('Unable to identify HR user profile');

  const { data: existing, error: existingErr } = await supabase
    .from('employee_documents')
    .select('id, employee_id, document_name, name')
    .eq('id', validated.id)
    .eq('tenant_id', tenantId)
    .single();

  if (existingErr || !existing) throw new NotFoundError('Document not found');

  const { data, error } = await supabase
    .from('employee_documents')
    .update({
      verification_status: validated.verificationStatus,
      rejection_reason: validated.verificationStatus === 'rejected' ? (validated.rejectionReason || null) : null,
      verified_by: userProfile.legacy_user_id || 1,
      verified_at: validated.verificationStatus === 'verified' ? new Date().toISOString() : null,
    })
    .eq('id', validated.id)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error) throw new BadRequestError(error.message);

  // Notify the employee when HR verifies or rejects their document
  try {
    const { data: emp } = await supabase
      .from('employees')
      .select('user_id')
      .eq('id', existing.employee_id)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (emp?.user_id) {
      const docTitle = existing.document_name || existing.name || 'Document';
      await supabase.from('notifications').insert({
        tenant_id: tenantId,
        user_id: emp.user_id,
        title:
          validated.verificationStatus === 'verified'
            ? `Document Verified: ${docTitle}`
            : `Document Rejected: ${docTitle}`,
        message:
          validated.verificationStatus === 'verified'
            ? `Your "${docTitle}" has been verified by HR.`
            : `Your "${docTitle}" was rejected (${validated.rejectionReason}). Please re-upload it in Document Vault.`,
        type: validated.verificationStatus === 'verified' ? 'success' : 'warning',
        link: '/dashboard/employees/documents',
      });
    }
  } catch {
    // non-fatal notification
  }

  return NextResponse.json(data);
}, { requireAuth: true });
