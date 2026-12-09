import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor, resolveTenantId } from '@/server/supabase/route-helpers';
import { documentRollbackSchema } from '@/server/validation/documents';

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

export const POST = withApiHandler(async (request, context) => {
  const userRole = (context.auth?.user?.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!ADMIN_ROLES.has(userRole)) {
    throw new ForbiddenError('Only Admin or HR Managers can restore document versions');
  }

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const body = await request.json();
  const validated = documentRollbackSchema.parse({
    documentId: Number(body.documentId),
    version: Number(body.version),
  });

  const { data: doc, error } = await supabase
    .from('employee_documents')
    .select('*')
    .eq('id', validated.documentId)
    .eq('tenant_id', tenantId)
    .single();

  if (error || !doc) throw new NotFoundError('Document not found');

  const history = Array.isArray(doc.version_history) ? doc.version_history : [];
  const target = history.find((v: any) => Number(v.version) === validated.version);
  if (!target || !target.fileUrl) {
    throw new NotFoundError(`Version ${validated.version} not found in history`);
  }

  const currentVersion = doc.current_version || doc.version || 1;
  const nextVersion = currentVersion + 1;
  const updatedHistory = [
    {
      version: currentVersion,
      fileUrl: doc.file_url,
      documentName: doc.document_name || doc.name,
      verificationStatus: doc.verification_status,
      rejectionReason: doc.rejection_reason || null,
      archivedAt: new Date().toISOString(),
    },
    ...history,
  ].slice(0, 20);

  const { data: updated, error: updateErr } = await supabase
    .from('employee_documents')
    .update({
      file_url: target.fileUrl,
      document_name: target.documentName || doc.document_name,
      name: target.documentName || doc.name,
      verification_status: target.verificationStatus || 'pending',
      rejection_reason: target.rejectionReason || null,
      version: nextVersion,
      current_version: nextVersion,
      version_history: updatedHistory,
    })
    .eq('id', validated.documentId)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (updateErr) throw new BadRequestError(updateErr.message);

  try {
    const actor = context.auth?.accessToken
      ? await getCurrentSupabaseActor(context.auth.accessToken).catch(() => null)
      : null;
    await supabase.from('audit_logs').insert({
      tenant_id: tenantId,
      actor_user_id: actor?.authUserId || null,
      action: 'document.version_restored',
      entity_type: 'employee_document',
      entity_id: String(doc.id),
      details: { restoredFromVersion: validated.version, newVersion: nextVersion },
    });
  } catch {
    // non-fatal audit log
  }

  return NextResponse.json({
    success: true,
    data: updated,
    message: `Restored file from version ${validated.version} as version ${nextVersion}`,
  });
}, { requireAuth: true });

