import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { gateCheckInSchema } from '@/server/validation/visitors';
import {
  PASS_STATUS,
  getVisitorPolicy,
  notifyVisitorUsers,
  recordVisitorAudit,
  validateCheckInTransition,
} from '@/server/visitors/service';

export const POST = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['gate_security.check_in']) {
    throw new ForbiddenError('You do not have permission to check in visitors');
  }

  const parsed = gateCheckInSchema.parse(await request.json());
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

  const policy = await getVisitorPolicy(supabase, tenantId);
  validateCheckInTransition({ pass, policy });

  const nowIso = new Date().toISOString();

  // Atomic conditional update prevents race-condition double check-in
  const { data: updated, error: updErr } = await supabase
    .from('visitor_passes')
    .update({
      status: PASS_STATUS.CHECKED_IN,
      check_in_at: nowIso,
      security_approved_by: actorUuid,
      security_approved_at: nowIso,
      check_in_gate: parsed.gateLocation || 'Main Gate',
      check_in_remarks: parsed.remarks || null,
      id_proof_type: parsed.idProofType || pass.id_proof_type || 'None',
      id_verification_status: parsed.idVerificationStatus,
      updated_at: nowIso,
    })
    .eq('id', pass.id)
    .eq('tenant_id', tenantId)
    .eq('status', PASS_STATUS.APPROVED)
    .is('check_in_at', null)
    .select('*, visitors(full_name, phone, company)')
    .single();

  if (updErr || !updated) {
    throw new ConflictError('Visitor pass was already checked in or modified');
  }

  await recordVisitorAudit(supabase, {
    tenantId,
    passId: pass.id,
    actorUserId: actorUuid,
    action: 'CHECK_IN',
    previousStatus: pass.status,
    newStatus: PASS_STATUS.CHECKED_IN,
    gateLocation: parsed.gateLocation || 'Main Gate',
    remarks: parsed.remarks || `ID Verification: ${parsed.idVerificationStatus}`,
    path: '/api/gate-security/check-in',
  });

  const visitorName = pass.visitors?.full_name || 'Your visitor';
  await notifyVisitorUsers(supabase, {
    tenantId,
    userIds: [pass.host_id, pass.created_by],
    title: 'Visitor Checked In',
    message: `${visitorName} (${pass.pass_number}) checked in at ${parsed.gateLocation || 'Main Gate'}.`,
    type: 'info',
    link: '/dashboard/visitors',
  });

  return NextResponse.json({ success: true, data: updated });
}, { requireAuth: true });

