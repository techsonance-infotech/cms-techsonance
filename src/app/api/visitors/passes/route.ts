import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { createVisitorInvitationSchema } from '@/server/validation/visitors';
import {
  PASS_STATUS,
  computeEffectiveStatus,
  generatePassNumber,
  generateQrToken,
  getVisitorPolicy,
  notifyVisitorUsers,
  recordVisitorAudit,
  validateVisitAgainstPolicy,
} from '@/server/visitors/service';

export const GET = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['visitor.view_own'] && !perms['visitor.view_all']) {
    throw new ForbiddenError('You do not have permission to view visitor invitations');
  }

  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId || null;

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get('scope');
  const statusFilter = searchParams.get('status');

  let query = supabase
    .from('visitor_passes')
    .select('*, visitors(*), host:host_id(id, first_name, last_name, email)')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(200);

  let migrationPending = false;
  let passes: any[] | null = null;

  if (!perms['visitor.view_all'] || scope === 'mine') {
    if (!actorUuid) {
      return NextResponse.json({ success: true, data: [], permissions: perms });
    }
    const { data, error } = await query.or(`host_id.eq.${actorUuid},created_by.eq.${actorUuid}`);
    if (error) {
      if (error.code === '42703' || String(error.message || '').includes('does not exist')) {
        migrationPending = true;
        const fallback = await supabase
          .from('visitor_passes')
          .select('*, visitors(*), host:host_id(id, first_name, last_name, email)')
          .eq('tenant_id', tenantId)
          .eq('host_id', actorUuid)
          .order('created_at', { ascending: false })
          .limit(200);
        if (fallback.error) throw fallback.error;
        passes = fallback.data;
      } else {
        throw error;
      }
    } else {
      passes = data;
    }
  } else {
    const { data, error } = await query;
    if (error) throw error;
    passes = data;
  }

  const now = new Date();
  let enriched = (passes || []).map((p: any) => ({
    ...p,
    effectiveStatus: computeEffectiveStatus(p, now),
  }));

  if (statusFilter && statusFilter !== 'all') {
    enriched = enriched.filter((p: any) => p.effectiveStatus === statusFilter);
  }

  return NextResponse.json({
    success: true,
    data: enriched,
    permissions: perms,
    migrationPending,
  });
}, { requireAuth: true });

export const POST = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['visitor.create']) {
    throw new ForbiddenError('You do not have permission to create visitor invitations');
  }

  const rawBody = await request.json();
  const parsed = createVisitorInvitationSchema.parse(rawBody);

  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId || null;

  // Resolve host employee from employees table.
  // Regular employees (without visitor.view_all) can only host visitors for themselves.
  const canAssignOtherHost = Boolean(perms['visitor.view_all']);
  let hostUserId = canAssignOtherHost ? (parsed.hostUserId || actorUuid) : actorUuid;
  let hostEmployeeId = canAssignOtherHost ? (parsed.hostEmployeeId || null) : null;
  let hostDepartment = parsed.hostDepartment || null;

  if (hostEmployeeId) {
    const { data: emp } = await supabase
      .from('employees')
      .select('id, user_id, department')
      .eq('id', hostEmployeeId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (emp) {
      hostUserId = emp.user_id || hostUserId;
      hostDepartment = emp.department || hostDepartment;
    }
  } else if (hostUserId) {
    const { data: emp } = await supabase
      .from('employees')
      .select('id, department')
      .eq('user_id', hostUserId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (emp) {
      hostEmployeeId = emp.id;
      hostDepartment = emp.department || hostDepartment;
    }
  }

  const scheduledStart = new Date(`${parsed.visitDate}T${parsed.expectedArrivalTime}:00`);
  const scheduledEnd = new Date(`${parsed.visitDate}T${parsed.expectedDepartureTime}:00`);

  const policy = await getVisitorPolicy(supabase, tenantId);
  validateVisitAgainstPolicy(scheduledStart, scheduledEnd, parsed.visitorType, policy);

  // Upsert visitor directory record (never store sensitive ID numbers)
  let visitorId = '';
  const matchFilter = parsed.email
    ? supabase.from('visitors').select('id').eq('tenant_id', tenantId).eq('email', parsed.email).maybeSingle()
    : supabase.from('visitors').select('id').eq('tenant_id', tenantId).eq('phone', parsed.mobileNumber).maybeSingle();

  const { data: existingVis } = await matchFilter;
  if (existingVis?.id) {
    visitorId = existingVis.id;
    await supabase
      .from('visitors')
      .update({
        full_name: parsed.fullName,
        phone: parsed.mobileNumber,
        company: parsed.company || null,
        id_proof_type: parsed.idProofType || 'None',
        id_verification_status: parsed.idVerificationStatus || 'pending',
        updated_at: new Date().toISOString(),
      })
      .eq('id', visitorId);
  } else {
    const { data: newVis, error: visInsErr } = await supabase
      .from('visitors')
      .insert({
        tenant_id: tenantId,
        full_name: parsed.fullName,
        email: parsed.email || `${parsed.mobileNumber}@visitor.local`,
        phone: parsed.mobileNumber,
        company: parsed.company || null,
        id_proof_type: parsed.idProofType || 'None',
        id_verification_status: parsed.idVerificationStatus || 'pending',
      })
      .select('id')
      .single();

    if (visInsErr || !newVis) throw visInsErr || new Error('Failed to save visitor details');
    visitorId = newVis.id;
  }

  const initialStatus = policy.requireApproval ? PASS_STATUS.PENDING : PASS_STATUS.APPROVED;
  const passNumber = generatePassNumber();
  const qrToken = generateQrToken();
  const nowIso = new Date().toISOString();

  const { data: pass, error: passErr } = await supabase
    .from('visitor_passes')
    .insert({
      tenant_id: tenantId,
      visitor_id: visitorId,
      host_id: hostUserId,
      host_employee_id: hostEmployeeId,
      host_department: hostDepartment,
      created_by: actorUuid,
      visitor_type: parsed.visitorType,
      purpose: parsed.purpose,
      scheduled_start: scheduledStart.toISOString(),
      scheduled_end: scheduledEnd.toISOString(),
      visitor_count: parsed.visitorCount,
      additional_visitors: parsed.additionalVisitors || [],
      vehicle_number: parsed.vehicleNumber || null,
      id_proof_type: parsed.idProofType || 'None',
      id_verification_status: parsed.idVerificationStatus || 'pending',
      notes: parsed.notes || null,
      status: initialStatus,
      pass_number: passNumber,
      qr_code_token: qrToken,
      is_walk_in: false,
      ...(initialStatus === PASS_STATUS.APPROVED ? { approved_at: nowIso, approved_by: actorUuid } : {}),
    })
    .select('*, visitors(*), host:host_id(id, first_name, last_name, email)')
    .single();

  if (passErr || !pass) throw passErr || new Error('Failed to create visitor invitation');

  await recordVisitorAudit(supabase, {
    tenantId,
    passId: pass.id,
    actorUserId: actorUuid,
    action: 'INVITATION_CREATED',
    newStatus: initialStatus,
    remarks: `Visitor ${parsed.fullName} (${parsed.visitorType})`,
    path: '/api/visitors/passes',
  });

  // Notify managers/admins if pending approval
  if (initialStatus === PASS_STATUS.PENDING) {
    const { data: approvers } = await supabase
      .from('users')
      .select('id, role')
      .eq('tenant_id', tenantId)
      .in('role', ['super_admin', 'superadmin', 'admin', 'hr_manager', 'manager', 'project_manager']);

    const approverIds = (approvers || [])
      .map((u: any) => u.id)
      .filter((id: string) => id !== actorUuid);

    await notifyVisitorUsers(supabase, {
      tenantId,
      userIds: approverIds,
      title: 'Visitor Approval Pending',
      message: `${parsed.fullName} (${parsed.visitorType}) invited for ${parsed.visitDate} awaits approval.`,
      type: 'info',
      link: '/dashboard/visitors',
    });
  }

  return NextResponse.json({ success: true, data: pass }, { status: 201 });
}, { requireAuth: true });
