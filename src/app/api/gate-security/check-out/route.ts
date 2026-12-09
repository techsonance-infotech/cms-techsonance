import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { gateCheckOutSchema } from '@/server/validation/visitors';
import {
  PASS_STATUS,
  notifyVisitorUsers,
  recordVisitorAudit,
  validateCheckOutTransition,
} from '@/server/visitors/service';

export const POST = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['gate_security.check_out']) {
    throw new ForbiddenError('You do not have permission to check out visitors');
  }

  const parsed = gateCheckOutSchema.parse(await request.json());
  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId || null;

  const { data: pass, error } = await supabase
    .from('visitor_passes')
    .select('*, visitors(full_name)')
    .eq('id', parsed.passId)
    .eq('tenant_id', tenantId)
    .single();

  if (error || !pass) throw new NotFoundError('Visitor pass not found');

  validateCheckOutTransition({ pass });

  const nowIso = new Date().toISOString();

  // Atomic conditional update prevents race-condition double check-out
  const { data: updated, error: updErr } = await supabase
    .from('visitor_passes')
    .update({
      status: PASS_STATUS.CHECKED_OUT,
      check_out_at: nowIso,
      check_out_by: actorUuid,
      check_out_gate: parsed.gateLocation || 'Main Gate',
      check_out_remarks: parsed.remarks || null,
      updated_at: nowIso,
    })
    .eq('id', pass.id)
    .eq('tenant_id', tenantId)
    .eq('status', PASS_STATUS.CHECKED_IN)
    .is('check_out_at', null)
    .select('*, visitors(full_name, phone, company)')
    .single();

  if (updErr || !updated) {
    throw new ConflictError('Visitor was already checked out');
  }

  await recordVisitorAudit(supabase, {
    tenantId,
    passId: pass.id,
    actorUserId: actorUuid,
    action: 'CHECK_OUT',
    previousStatus: pass.status,
    newStatus: PASS_STATUS.CHECKED_OUT,
    gateLocation: parsed.gateLocation || 'Main Gate',
    remarks: parsed.remarks || 'Visitor exited premises',
    path: '/api/gate-security/check-out',
  });

  const visitorName = pass.visitors?.full_name || 'Your visitor';
  await notifyVisitorUsers(supabase, {
    tenantId,
    userIds: [pass.host_id, pass.created_by],
    title: 'Visitor Checked Out',
    message: `${visitorName} (${pass.pass_number}) checked out from ${parsed.gateLocation || 'Main Gate'}.`,
    type: 'success',
    link: '/dashboard/visitors',
  });

  return NextResponse.json({ success: true, data: updated });
}, { requireAuth: true });

