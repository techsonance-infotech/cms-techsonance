import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { walkInVisitorSchema } from '@/server/validation/visitors';
import {
  PASS_STATUS,
  generatePassNumber,
  generateQrToken,
  getVisitorPolicy,
  notifyVisitorUsers,
  recordVisitorAudit,
} from '@/server/visitors/service';

export const POST = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['gate_security.walk_in']) {
    throw new ForbiddenError('You do not have permission to register walk-in visitors');
  }

  const supabase = getAdminRouteSupabase();
  const policy = await getVisitorPolicy(supabase, tenantId);
  if (!policy.allowWalkIn) {
    throw new ForbiddenError('Walk-in visitor registration is disabled by company policy');
  }

  const parsed = walkInVisitorSchema.parse(await request.json());
  const actor = await getCurrentSupabaseActor(context.auth!.accessToken).catch(() => null);
  const actorUuid = actor?.authUserId || user.providerUserId || null;

  let hostUserId = parsed.hostUserId || null;
  let hostEmployeeId = parsed.hostEmployeeId || null;
  let hostDepartment: string | null = null;

  if (hostEmployeeId) {
    const { data: emp } = await supabase
      .from('employees')
      .select('id, user_id, department')
      .eq('id', hostEmployeeId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (emp) {
      hostUserId = emp.user_id || hostUserId;
      hostDepartment = emp.department || null;
    }
  }

  // Upsert visitor
  let visitorId = '';
  const { data: existingVis } = await supabase
    .from('visitors')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('phone', parsed.mobileNumber)
    .maybeSingle();

  if (existingVis?.id) {
    visitorId = existingVis.id;
  } else {
    const { data: newVis, error: visErr } = await supabase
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

    if (visErr || !newVis) throw visErr || new Error('Failed to create walk-in visitor');
    visitorId = newVis.id;
  }

  const now = new Date();
  const end = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  // Walk-ins ALWAYS require approval before entry unless policy explicitly disables walk-in approval
  const initialStatus = policy.requireWalkInHostApproval ? PASS_STATUS.PENDING : PASS_STATUS.APPROVED;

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
      scheduled_start: now.toISOString(),
      scheduled_end: end.toISOString(),
      visitor_count: parsed.visitorCount,
      vehicle_number: parsed.vehicleNumber || null,
      id_proof_type: parsed.idProofType || 'None',
      id_verification_status: parsed.idVerificationStatus || 'pending',
      notes: parsed.notes || null,
      status: initialStatus,
      pass_number: generatePassNumber(now),
      qr_code_token: generateQrToken(),
      is_walk_in: true,
      check_in_gate: parsed.gateLocation || 'Main Gate',
    })
    .select('*, visitors(full_name, phone, company)')
    .single();

  if (passErr || !pass) throw passErr || new Error('Failed to register walk-in visitor');

  await recordVisitorAudit(supabase, {
    tenantId,
    passId: pass.id,
    actorUserId: actorUuid,
    action: 'WALK_IN_REGISTERED',
    newStatus: initialStatus,
    gateLocation: parsed.gateLocation || 'Main Gate',
    remarks: `Walk-in visitor ${parsed.fullName} registered at gate`,
    path: '/api/gate-security/walk-in',
  });

  // Notify host and managers for approval
  const { data: approvers } = await supabase
    .from('users')
    .select('id')
    .eq('tenant_id', tenantId)
    .in('role', ['super_admin', 'superadmin', 'admin', 'hr_manager', 'manager', 'project_manager']);

  await notifyVisitorUsers(supabase, {
    tenantId,
    userIds: [hostUserId, ...(approvers || []).map((a: any) => a.id)],
    title: 'Walk-In Visitor Awaiting Approval',
    message: `${parsed.fullName} (${parsed.visitorType}) arrived at ${parsed.gateLocation || 'Main Gate'} for: ${parsed.purpose}.`,
    type: 'warning',
    link: '/dashboard/visitors',
  });

  return NextResponse.json({ success: true, data: pass }, { status: 201 });
}, { requireAuth: true });

