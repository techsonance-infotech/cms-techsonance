import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError } from '@/server/http/errors';
import { getAdminRouteSupabase, resolveTenantId } from '@/server/supabase/route-helpers';
import {
  DEFAULT_DOCUMENT_CATEGORIES,
  documentCategorySchema,
  updateDocumentCategorySchema,
} from '@/server/validation/documents';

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

export const GET = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const includeInactive = new URL(request.url).searchParams.get('includeInactive') === 'true';

  const { data, error } = await supabase
    .from('document_categories')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });

  if (error) throw new BadRequestError(error.message);

  let categories = data || [];

  // Auto-seed standard onboarding categories for the tenant on first load
  if (categories.length === 0) {
    const seedRows = DEFAULT_DOCUMENT_CATEGORIES.map((c) => ({
      tenant_id: tenantId,
      name: c.name,
      description: c.description,
      is_required: c.isRequired,
    }));

    const { data: seeded, error: seedError } = await supabase
      .from('document_categories')
      .insert(seedRows)
      .select('*');

    if (!seedError && seeded) {
      categories = seeded;
    }
  }

  const filtered = includeInactive
    ? categories
    : categories.filter((c: any) => c.is_active !== false);

  return NextResponse.json(filtered);
}, { requireAuth: true });

export const POST = withApiHandler(async (request, context) => {
  if (!isAdminUser(context.auth?.user?.role)) {
    throw new ForbiddenError('Only Admin or HR Managers can create document requirements');
  }

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const body = await request.json();
  const validated = documentCategorySchema.parse(body);

  const insertPayload: Record<string, any> = {
    tenant_id: tenantId,
    name: validated.name,
    description: validated.description || null,
    is_required: validated.isRequired,
  };

  let { data, error } = await supabase
    .from('document_categories')
    .insert({
      ...insertPayload,
      is_active: validated.isActive,
      sort_order: validated.sortOrder,
    })
    .select()
    .single();

  if (error && (error.code === '42703' || error.message.includes('does not exist'))) {
    const fallback = await supabase
      .from('document_categories')
      .insert(insertPayload)
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error) throw new BadRequestError(error.message);
  return NextResponse.json(data, { status: 201 });
}, { requireAuth: true });

export const PATCH = withApiHandler(async (request, context) => {
  if (!isAdminUser(context.auth?.user?.role)) {
    throw new ForbiddenError('Only Admin or HR Managers can update document requirements');
  }

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const body = await request.json();
  const validated = updateDocumentCategorySchema.parse(body);

  const updates: Record<string, any> = {};
  if (validated.name !== undefined) updates.name = validated.name;
  if (validated.description !== undefined) updates.description = validated.description;
  if (validated.isRequired !== undefined) updates.is_required = validated.isRequired;
  if (validated.isActive !== undefined) updates.is_active = validated.isActive;
  if (validated.sortOrder !== undefined) updates.sort_order = validated.sortOrder;

  let { data, error } = await supabase
    .from('document_categories')
    .update(updates)
    .eq('id', validated.id)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error && (error.code === '42703' || error.message.includes('does not exist'))) {
    const minimalUpdates: Record<string, any> = {};
    if (validated.name !== undefined) minimalUpdates.name = validated.name;
    if (validated.description !== undefined) minimalUpdates.description = validated.description;
    if (validated.isRequired !== undefined) minimalUpdates.is_required = validated.isRequired;
    const fallback = await supabase
      .from('document_categories')
      .update(minimalUpdates)
      .eq('id', validated.id)
      .eq('tenant_id', tenantId)
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error) throw new BadRequestError(error.message);
  return NextResponse.json(data);
}, { requireAuth: true });

export const DELETE = withApiHandler(async (request, context) => {
  if (!isAdminUser(context.auth?.user?.role)) {
    throw new ForbiddenError('Only Admin or HR Managers can delete document requirements');
  }

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const id = new URL(request.url).searchParams.get('id');
  if (!id || !Number.isInteger(Number(id))) {
    throw new BadRequestError('Valid category id is required');
  }

  const { error } = await supabase
    .from('document_categories')
    .delete()
    .eq('id', Number(id))
    .eq('tenant_id', tenantId);

  if (error) throw new BadRequestError(error.message);
  return NextResponse.json({ success: true });
}, { requireAuth: true });
