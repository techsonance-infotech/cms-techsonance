import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { visitorApprovalSchema } from '@/server/validation/visitors';
import {
  PASS_STATUS,
  generatePassNumber,
  generateQrToken,
  getVisitorPolicy,
  notifyVisitorUsers,
  recordVisitorAudit,
  validateApprovalTransition,
} from '@/server/visitors/service';

export const POST = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  const body = visitorApprovalSchema.parse(await request.json());

  if (body.action === 'Approve' && !perms['visitor.approve']) {
    throw new ForbiddenError('You do not have permission to approve visitor invitations');
  }
  if (body.action === 'Reject' && !perms['visitor.reject']) {
    throw new ForbiddenError('You do not have permission to reject visitor invitations');
  }

  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId;
  if (!actorUuid) throw new BadRequestError('Unable to resolve approver identity');

  const { data: pass, error: fetchErr } = await supabase
    .from('visitor_passes')
    .select('*, visitors(*)')
    .eq('id', body.passId)
    .eq('tenant_id', tenantId)
    .single();

  if (fetchErr || !pass) throw new NotFoundError('Visitor invitation not found');

  const policy = await getVisitorPolicy(supabase, tenantId);
  validateApprovalTransition({
    pass,
    actorUserId: actorUuid,
    action: body.action,
    rejectionReason: body.rejectionReason,
    preventSelfApproval: policy.preventSelfApproval,
  });

  const nowIso = new Date().toISOString();
  const nextStatus = body.action === 'Approve' ? PASS_STATUS.APPROVED : PASS_STATUS.REJECTED;

  const updateFields: Record<string, any> = {
    status: nextStatus,
    approved_by: actorUuid,
    approved_at: nowIso,
    approval_remarks: body.remarks || null,
    rejection_reason: body.action === 'Reject' ? body.rejectionReason : null,
    updated_at: nowIso,
  };

  if (body.action === 'Approve') {
    updateFields.pass_number = pass.pass_number || generatePassNumber();
    updateFields.qr_code_token = pass.qr_code_token || generateQrToken();
  }

  // Atomic conditional update on previous status to prevent duplicate/race approvals
  const { data: updated, error: updErr } = await supabase
    .from('visitor_passes')
    .update(updateFields)
    .eq('id', pass.id)
    .eq('tenant_id', tenantId)
    .eq('status', pass.status)
    .select('*, visitors(*), host:host_id(id, first_name, last_name, email)')
    .single();

  if (updErr || !updated) {
    throw new ConflictError('Invitation was already processed by another approver');
  }

  await recordVisitorAudit(supabase, {
    tenantId,
    passId: pass.id,
    actorUserId: actorUuid,
    action: body.action === 'Approve' ? 'APPROVED' : 'REJECTED',
    previousStatus: pass.status,
    newStatus: nextStatus,
    remarks: body.action === 'Reject' ? body.rejectionReason : body.remarks,
    path: '/api/visitors/approvals',
  });

  // Notify host and creator
  const visitorName = pass.visitors?.full_name || 'Visitor';
  await notifyVisitorUsers(supabase, {
    tenantId,
    userIds: [pass.host_id, pass.created_by],
    title: body.action === 'Approve' ? 'Visitor Pass Approved' : 'Visitor Invitation Rejected',
    message:
      body.action === 'Approve'
        ? `Pass ${updated.pass_number} generated for ${visitorName}.`
        : `Invitation for ${visitorName} was rejected: ${body.rejectionReason}`,
    type: body.action === 'Approve' ? 'success' : 'warning',
    link: '/dashboard/visitors',
  });

  return NextResponse.json({ success: true, data: updated });
}, { requireAuth: true });
