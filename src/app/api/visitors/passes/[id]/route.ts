import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { cancelVisitorPassSchema, updateVisitorInvitationSchema } from '@/server/validation/visitors';
import { PASS_STATUS, computeEffectiveStatus, recordVisitorAudit } from '@/server/visitors/service';

export const GET = withApiHandler(async (_request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  const id = context.params?.id;
  if (!tenantId || !id) throw new BadRequestError('Pass ID and tenant context required');

  const perms = resolveVisitorPermissions(user);
  if (!perms['visitor.view_own'] && !perms['visitor.view_all']) {
    throw new ForbiddenError('Insufficient permissions');
  }

  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId || null;

  const { data: pass, error } = await supabase
    .from('visitor_passes')
    .select('*, visitors(*), host:host_id(id, first_name, last_name, email)')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();

  if (error || !pass) throw new NotFoundError('Visitor invitation not found');

  if (!perms['visitor.view_all'] && pass.host_id !== actorUuid && pass.created_by !== actorUuid) {
    throw new ForbiddenError('You can only view your own visitor invitations');
  }

  return NextResponse.json({
    success: true,
    data: { ...pass, effectiveStatus: computeEffectiveStatus(pass) },
  });
}, { requireAuth: true });

export const PATCH = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  const id = context.params?.id;
  if (!tenantId || !id) throw new BadRequestError('Pass ID and tenant context required');

  const perms = resolveVisitorPermissions(user);
  if (!perms['visitor.update']) {
    throw new ForbiddenError('You do not have permission to update visitor invitations');
  }

  const parsed = updateVisitorInvitationSchema.parse(await request.json());
  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId || null;

  const { data: existing } = await supabase
    .from('visitor_passes')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();

  if (!existing) throw new NotFoundError('Visitor invitation not found');
  if (!perms['visitor.view_all'] && existing.host_id !== actorUuid && existing.created_by !== actorUuid) {
    throw new ForbiddenError('You can only update your own invitations');
  }

  const eff = computeEffectiveStatus(existing);
  if (eff !== PASS_STATUS.PENDING) {
    throw new ConflictError(`Only Pending Approval invitations can be edited (current status: ${eff})`);
  }

  const updateFields: Record<string, any> = { updated_at: new Date().toISOString() };
  if (parsed.visitorType) updateFields.visitor_type = parsed.visitorType;
  if (parsed.purpose) updateFields.purpose = parsed.purpose;
  if (parsed.visitorCount !== undefined) updateFields.visitor_count = parsed.visitorCount;
  if (parsed.vehicleNumber !== undefined) updateFields.vehicle_number = parsed.vehicleNumber;
  if (parsed.idProofType !== undefined) updateFields.id_proof_type = parsed.idProofType;
  if (parsed.idVerificationStatus !== undefined) updateFields.id_verification_status = parsed.idVerificationStatus;
  if (parsed.notes !== undefined) updateFields.notes = parsed.notes;

  if (parsed.visitDate && parsed.expectedArrivalTime && parsed.expectedDepartureTime) {
    updateFields.scheduled_start = new Date(`${parsed.visitDate}T${parsed.expectedArrivalTime}:00`).toISOString();
    updateFields.scheduled_end = new Date(`${parsed.visitDate}T${parsed.expectedDepartureTime}:00`).toISOString();
  }

  const { data: updated, error } = await supabase
    .from('visitor_passes')
    .update(updateFields)
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .select('*, visitors(*), host:host_id(id, first_name, last_name, email)')
    .single();

  if (error || !updated) throw error || new Error('Update failed');

  await recordVisitorAudit(supabase, {
    tenantId,
    passId: id,
    actorUserId: actorUuid,
    action: 'INVITATION_UPDATED',
    previousStatus: existing.status,
    newStatus: updated.status,
    path: `/api/visitors/passes/${id}`,
  });

  return NextResponse.json({ success: true, data: updated });
}, { requireAuth: true });

export const DELETE = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  const id = context.params?.id;
  if (!tenantId || !id) throw new BadRequestError('Pass ID and tenant context required');

  const perms = resolveVisitorPermissions(user);
  if (!perms['visitor.cancel']) {
    throw new ForbiddenError('You do not have permission to cancel visitor invitations');
  }

  const body = await request.json().catch(() => ({}));
  const { reason } = cancelVisitorPassSchema.parse(body);

  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId || null;

  const { data: existing } = await supabase
    .from('visitor_passes')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();

  if (!existing) throw new NotFoundError('Visitor invitation not found');
  if (!perms['visitor.view_all'] && existing.host_id !== actorUuid && existing.created_by !== actorUuid) {
    throw new ForbiddenError('You can only cancel your own invitations');
  }

  const eff = computeEffectiveStatus(existing);
  if (eff !== PASS_STATUS.PENDING && eff !== PASS_STATUS.APPROVED) {
    throw new ConflictError(`Cannot cancel invitation with status: ${eff}`);
  }

  const nowIso = new Date().toISOString();
  const { data: cancelled, error } = await supabase
    .from('visitor_passes')
    .update({
      status: PASS_STATUS.CANCELLED,
      cancelled_by: actorUuid,
      cancelled_at: nowIso,
      cancellation_reason: reason || 'Cancelled by user',
      updated_at: nowIso,
    })
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .select('*, visitors(*)')
    .single();

  if (error || !cancelled) throw error || new Error('Cancellation failed');

  await recordVisitorAudit(supabase, {
    tenantId,
    passId: id,
    actorUserId: actorUuid,
    action: 'INVITATION_CANCELLED',
    previousStatus: existing.status,
    newStatus: PASS_STATUS.CANCELLED,
    remarks: reason || 'Cancelled by user',
    path: `/api/visitors/passes/${id}`,
  });

  return NextResponse.json({ success: true, data: cancelled });
}, { requireAuth: true });

