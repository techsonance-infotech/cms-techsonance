import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { visitorPolicyUpdateSchema } from '@/server/validation/visitors';
import { getVisitorPolicy } from '@/server/visitors/service';

export const GET = withApiHandler(async (_request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['visitor.create'] && !perms['visitor.view_all'] && !perms['gate_security.access']) {
    throw new ForbiddenError('Insufficient permissions');
  }

  const supabase = getAdminRouteSupabase();
  const policy = await getVisitorPolicy(supabase, tenantId);
  return NextResponse.json({ success: true, data: policy });
}, { requireAuth: true });

export const PUT = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['visitor.policy.manage']) {
    throw new ForbiddenError('Only administrators can update visitor policies');
  }

  const parsed = visitorPolicyUpdateSchema.parse(await request.json());
  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId || null;

  const current = await getVisitorPolicy(supabase, tenantId);
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('visitor_policies')
    .upsert(
      {
        tenant_id: tenantId,
        allowed_categories: parsed.allowedCategories ?? current.allowedCategories,
        require_approval: parsed.requireApproval ?? current.requireApproval,
        prevent_self_approval: parsed.preventSelfApproval ?? current.preventSelfApproval,
        entry_window_before_minutes: parsed.entryWindowBeforeMinutes ?? current.entryWindowBeforeMinutes,
        entry_window_after_minutes: parsed.entryWindowAfterMinutes ?? current.entryWindowAfterMinutes,
        max_visit_duration_hours: parsed.maxVisitDurationHours ?? current.maxVisitDurationHours,
        allow_walk_in: parsed.allowWalkIn ?? current.allowWalkIn,
        require_walk_in_host_approval: parsed.requireWalkInHostApproval ?? current.requireWalkInHostApproval,
        updated_by: actorUuid,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id' }
    )
    .select('*')
    .single();

  if (error) throw error;

  try {
    await supabase.from('audit_logs').insert({
      tenant_id: tenantId,
      actor_user_id: actorUuid,
      action: 'VISITOR_POLICY_UPDATED',
      resource_type: 'visitor_policy',
      resource_id: tenantId,
      method: 'PUT',
      path: '/api/visitors/policies',
      details: parsed,
      created_at: nowIso,
    });
  } catch {}

  return NextResponse.json({ success: true, data });
}, { requireAuth: true });

