import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor, resolveTenantId } from '@/server/supabase/route-helpers';
import { createSignedTenantFileUrl, type StorageKind } from '@/server/supabase/storage';
import { documentShareSchema } from '@/server/validation/documents';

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
    throw new ForbiddenError('Only Admin or HR Managers can generate secure share links');
  }

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const body = await request.json();
  const validated = documentShareSchema.parse({
    documentId: Number(body.documentId),
    expiresInHours: Number(body.expiresInHours || 24),
  });

  const { data: doc, error } = await supabase
    .from('employee_documents')
    .select('id, document_name, name, file_url')
    .eq('id', validated.documentId)
    .eq('tenant_id', tenantId)
    .single();

  if (error || !doc) throw new NotFoundError('Document not found');
  if (!doc.file_url) throw new BadRequestError('Document has no uploaded file');

  let signedUrl = doc.file_url;
  const expiresInSeconds = validated.expiresInHours * 3600;

  if (doc.file_url.startsWith('/api/upload')) {
    const parsedUrl = new URL(doc.file_url, 'http://localhost');
    const kind = (parsedUrl.searchParams.get('kind') || 'employee_document') as StorageKind;
    const filePath = parsedUrl.searchParams.get('path');
    if (!filePath) throw new BadRequestError('Stored file path is invalid');
    signedUrl = await createSignedTenantFileUrl({
      tenantId,
      kind,
      path: filePath,
      expiresIn: expiresInSeconds,
    });
  }

  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();

  try {
    const actor = context.auth?.accessToken
      ? await getCurrentSupabaseActor(context.auth.accessToken).catch(() => null)
      : null;
    await supabase.from('audit_logs').insert({
      tenant_id: tenantId,
      actor_user_id: actor?.authUserId || null,
      action: 'document.shared',
      entity_type: 'employee_document',
      entity_id: String(doc.id),
      details: {
        documentName: doc.document_name || doc.name,
        expiresInHours: validated.expiresInHours,
        expiresAt,
      },
    });
  } catch {
    // non-fatal audit log
  }

  return NextResponse.json({
    success: true,
    signedUrl,
    expiresAt,
    expiresInHours: validated.expiresInHours,
  });
}, { requireAuth: true });

