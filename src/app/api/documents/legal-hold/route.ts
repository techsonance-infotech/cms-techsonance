import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor, resolveTenantId } from '@/server/supabase/route-helpers';
import { documentLegalHoldSchema } from '@/server/validation/documents';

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
    throw new ForbiddenError('Only Admin or HR Managers can update legal hold status');
  }

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const body = await request.json();
  const validated = documentLegalHoldSchema.parse({
    documentId: Number(body.documentId),
    isLegalHold: Boolean(body.isLegalHold),
  });

  const { data: doc, error } = await supabase
    .from('employee_documents')
    .update({ is_legal_hold: validated.isLegalHold })
    .eq('id', validated.documentId)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error) {
    if (error.code === '42703' || error.message.includes('does not exist')) {
      throw new BadRequestError(
        'Legal Hold column is not in the database yet. Run supabase/migrations/20261208_document_vault_requirements.sql.'
      );
    }
    throw new BadRequestError(error.message);
  }
  if (!doc) throw new NotFoundError('Document not found');

  try {
    const actor = context.auth?.accessToken
      ? await getCurrentSupabaseActor(context.auth.accessToken).catch(() => null)
      : null;
    await supabase.from('audit_logs').insert({
      tenant_id: tenantId,
      actor_user_id: actor?.authUserId || null,
      action: validated.isLegalHold ? 'document.legal_hold_enabled' : 'document.legal_hold_released',
      entity_type: 'employee_document',
      entity_id: String(doc.id),
      details: { documentName: doc.document_name || doc.name },
    });
  } catch {
    // non-fatal audit log
  }

  return NextResponse.json({ success: true, data: doc });
}, { requireAuth: true });

