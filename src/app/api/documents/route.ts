import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor, resolveTenantId } from '@/server/supabase/route-helpers';
import { employeeDocumentSchema } from '@/server/validation/documents';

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

function isAdminUser(role?: string | null): boolean {
  const normalized = (role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  return ADMIN_ROLES.has(normalized);
}

async function resolveSelfEmployeeId(supabase: any, tenantId: string, user: any, accessToken?: string | null) {
  const actor = accessToken ? await getCurrentSupabaseActor(accessToken).catch(() => null) : null;
  const userIdentifier = actor?.authUserId || user?.providerUserId || user?.id;
  const { data: selfEmp } = await supabase
    .from('employees')
    .select('id')
    .or(`user_id.eq.${userIdentifier},id.eq.${typeof userIdentifier === 'number' ? userIdentifier : 0}`)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (selfEmp?.id) return Number(selfEmp.id);
  if (typeof user?.id === 'number') return user.id;
  return null;
}

export const GET = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const searchParams = new URL(request.url).searchParams;
  let employeeId = searchParams.get('employeeId');

  const user = context.auth?.user;
  const admin = isAdminUser(user?.role);

  // If not admin/HR, scope strictly to the employee's own records
  if (!admin) {
    const selfId = await resolveSelfEmployeeId(supabase, tenantId, user, context.auth?.accessToken);
    if (selfId) {
      employeeId = String(selfId);
    }
  }

  let query = supabase
    .from('employee_documents')
    .select('*')
    .eq('tenant_id', tenantId);

  if (employeeId) {
    query = query.eq('employee_id', Number(employeeId));
  }

  let docsResult = await query.order('created_at', { ascending: false });
  if (docsResult.error && docsResult.error.message.includes('created_at')) {
    docsResult = await query.order('uploaded_at', { ascending: false });
  }
  const { data: docs, error: docsError } = docsResult;
  if (docsError) throw new BadRequestError(docsError.message);

  const { data: cats, error: catsError } = await supabase
    .from('document_categories')
    .select('*')
    .eq('tenant_id', tenantId);
  if (catsError) throw new BadRequestError(catsError.message);

  const combined = (docs || []).map((d: any) => ({
    ...d,
    document_name: d.document_name || d.name || 'Untitled Document',
    document_categories:
      (cats || []).find((c: any) => c.id === d.category_id) ||
      (d.document_type ? { name: d.document_type.replace(/_/g, ' ') } : { name: 'Identity Proof' }),
  }));

  return NextResponse.json(combined);
}, { requireAuth: true });

export const POST = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  const accessToken = context.auth?.accessToken;
  if (!tenantId) throw new BadRequestError('Tenant credentials required');

  const actor = accessToken ? await getCurrentSupabaseActor(accessToken).catch(() => null) : null;
  const actorAuthUserId = actor?.authUserId || null;

  const body = await request.json();
  const user = context.auth?.user;
  const admin = isAdminUser(user?.role);

  let targetEmployeeId = body.employeeId ? Number(body.employeeId) : null;
  if (!admin || !targetEmployeeId) {
    targetEmployeeId = await resolveSelfEmployeeId(supabase, tenantId, user, accessToken);
  }

  if (!targetEmployeeId) {
    throw new BadRequestError('Target employee could not be resolved');
  }

  const validated = employeeDocumentSchema.parse({
    ...body,
    employeeId: targetEmployeeId,
  });

  const { data, error } = await supabase
    .from('employee_documents')
    .insert({
      tenant_id: tenantId,
      employee_id: validated.employeeId,
      category_id: validated.categoryId,
      name: validated.documentName,
      document_name: validated.documentName,
      document_type: 'other',
      uploaded_by: actorAuthUserId || String(user?.id || ''),
      file_url: validated.fileUrl || '',
      expiry_date: validated.expiryDate || null,
      verification_status: 'pending',
      version: 1,
    })
    .select()
    .single();

  if (error) throw new BadRequestError(error.message);

  try {
    await supabase.from('audit_logs').insert({
      tenant_id: tenantId,
      actor_user_id: actorAuthUserId,
      action: 'document.uploaded',
      entity_type: 'employee_document',
      entity_id: String(data.id),
      details: { documentName: validated.documentName, employeeId: validated.employeeId, categoryId: validated.categoryId },
    });
  } catch {
    // non-fatal audit log
  }

  return NextResponse.json(data);
}, { requireAuth: true });

// PUT: Re-upload / Update existing document (e.g., after HR rejection) and snapshot version history
export const PUT = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const user = context.auth?.user;
  const admin = isAdminUser(user?.role);
  const body = await request.json();
  const { id, fileUrl, documentName, categoryId } = body;
  if (!id || !fileUrl) throw new BadRequestError('Document id and fileUrl are required');

  const { data: existing, error: findError } = await supabase
    .from('employee_documents')
    .select('*')
    .eq('id', Number(id))
    .eq('tenant_id', tenantId)
    .single();

  if (findError || !existing) throw new NotFoundError('Document record not found');

  if (!admin) {
    const selfId = await resolveSelfEmployeeId(supabase, tenantId, user, context.auth?.accessToken);
    if (!selfId || Number(existing.employee_id) !== selfId) {
      throw new ForbiddenError('You can only update your own documents');
    }
    if (existing.verification_status === 'verified') {
      throw new ForbiddenError('Verified documents cannot be modified by employees');
    }
  }

  const prevVersion = existing.current_version || existing.version || 1;
  const newVersion = prevVersion + 1;
  const prevHistory = Array.isArray(existing.version_history) ? existing.version_history : [];
  const nextHistory = [
    {
      version: prevVersion,
      fileUrl: existing.file_url,
      documentName: existing.document_name || existing.name,
      verificationStatus: existing.verification_status,
      rejectionReason: existing.rejection_reason || null,
      archivedAt: new Date().toISOString(),
    },
    ...prevHistory,
  ].slice(0, 20);

  const baseUpdate: Record<string, any> = {
    file_url: fileUrl,
    document_name: documentName || existing.document_name,
    name: documentName || existing.name,
    category_id: categoryId || existing.category_id,
    verification_status: 'pending',
    rejection_reason: null,
    verified_by: null,
    verified_at: null,
    version: newVersion,
    created_at: new Date().toISOString(),
  };

  let { data: updated, error: updateError } = await supabase
    .from('employee_documents')
    .update({
      ...baseUpdate,
      current_version: newVersion,
      version_history: nextHistory,
    })
    .eq('id', Number(id))
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (updateError && (updateError.code === '42703' || updateError.message.includes('does not exist'))) {
    const fallback = await supabase
      .from('employee_documents')
      .update(baseUpdate)
      .eq('id', Number(id))
      .eq('tenant_id', tenantId)
      .select()
      .single();
    updated = fallback.data;
    updateError = fallback.error;
  }

  if (updateError) throw new BadRequestError(updateError.message);

  try {
    await supabase.from('document_versions').insert({
      tenant_id: tenantId,
      document_id: Number(id),
      version: newVersion,
      file_url: fileUrl,
      change_summary: 'Re-uploaded document submitted for review',
    });
  } catch {
    // optional table
  }

  return NextResponse.json({
    success: true,
    data: updated,
    message: 'Document re-uploaded successfully and submitted for review.',
  });
}, { requireAuth: true });

export const DELETE = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const searchParams = new URL(request.url).searchParams;
  const id = searchParams.get('id');
  if (!id) throw new BadRequestError('id is required');

  const { data: existing, error: fetchErr } = await supabase
    .from('employee_documents')
    .select('*')
    .eq('id', Number(id))
    .eq('tenant_id', tenantId)
    .single();

  if (fetchErr || !existing) throw new NotFoundError('Document not found');

  if (existing.is_legal_hold) {
    throw new ForbiddenError('Document is locked under Legal Hold and cannot be deleted');
  }

  const user = context.auth?.user;
  const admin = isAdminUser(user?.role);
  if (!admin) {
    const selfId = await resolveSelfEmployeeId(supabase, tenantId, user, context.auth?.accessToken);
    if (!selfId || Number(existing.employee_id) !== selfId) {
      throw new ForbiddenError('You can only delete your own pending documents');
    }
    if (existing.verification_status === 'verified') {
      throw new ForbiddenError('Verified documents cannot be deleted');
    }
  }

  const { error } = await supabase
    .from('employee_documents')
    .delete()
    .eq('id', Number(id))
    .eq('tenant_id', tenantId);

  if (error) throw new BadRequestError(error.message);
  return NextResponse.json({ success: true });
}, { requireAuth: true });
