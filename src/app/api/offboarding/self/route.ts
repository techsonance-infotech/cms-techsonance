import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ConflictError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor, resolveTenantId } from '@/server/supabase/route-helpers';
import { getLocalAttendanceDate } from '@/server/attendance/engine';

async function resolveSelfEmployee(supabase: any, tenantId: string, user: any, accessToken?: string | null) {
  const actor = accessToken ? await getCurrentSupabaseActor(accessToken).catch(() => null) : null;
  const authUserId = actor?.authUserId || user?.providerUserId || null;

  let query = supabase.from('employees').select('*').eq('tenant_id', tenantId);
  if (authUserId) {
    query = query.eq('user_id', authUserId);
  } else if (typeof user?.id === 'number') {
    query = query.eq('id', user.id);
  }

  const { data: emp } = await query.maybeSingle();
  return { emp, authUserId };
}

export const GET = withApiHandler(async (_request, context) => {
  const accessToken = context.auth?.accessToken;
  if (!accessToken) throw new BadRequestError('Authorization required');

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const { emp: rawEmployee } = await resolveSelfEmployee(supabase, tenantId, context.auth?.user, accessToken);

  if (!rawEmployee) {
    return NextResponse.json({
      success: true,
      employee: null,
      workflow: null,
      tasks: [],
      auditLogs: [],
    });
  }

  const skillsMeta =
    rawEmployee.skills && typeof rawEmployee.skills === 'object' && !Array.isArray(rawEmployee.skills)
      ? rawEmployee.skills
      : {};
  const resolvedNoticePeriod = Number(
    rawEmployee.notice_period ?? skillsMeta.noticePeriod ?? 30
  );

  const employee = {
    id: rawEmployee.id,
    employee_id: rawEmployee.employee_id,
    department: rawEmployee.department,
    designation: rawEmployee.designation,
    date_of_joining: rawEmployee.date_of_joining,
    notice_period: Number.isFinite(resolvedNoticePeriod) && resolvedNoticePeriod >= 0 ? resolvedNoticePeriod : 30,
    status: rawEmployee.status,
  };

  const [{ data: workflow }, { data: tasks }, { data: auditLogs }] = await Promise.all([
    supabase
      .from('offboarding_workflows')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('employee_id', Number(employee.id))
      .maybeSingle(),
    supabase
      .from('employee_offboarding')
      .select('*, offboarding_tasks(*)')
      .eq('tenant_id', tenantId)
      .eq('employee_id', Number(employee.id)),
    supabase
      .from('offboarding_audit_logs')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('employee_id', Number(employee.id))
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  return NextResponse.json({
    success: true,
    employee,
    workflow: workflow || null,
    tasks: tasks || [],
    auditLogs: auditLogs || [],
  });
}, { requireAuth: true });

export const POST = withApiHandler(async (request, context) => {
  const accessToken = context.auth?.accessToken;
  if (!accessToken) throw new BadRequestError('Authorization required');

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const { emp: employee, authUserId } = await resolveSelfEmployee(supabase, tenantId, context.auth?.user, accessToken);

  if (!employee) {
    throw new NotFoundError('No employee profile linked to your account');
  }

  const skillsMeta =
    employee.skills && typeof employee.skills === 'object' && !Array.isArray(employee.skills)
      ? employee.skills
      : {};
  const noticePeriodDays = Number(
    employee.notice_period ?? skillsMeta.noticePeriod ?? 30
  );
  const body = await request.json();
  const today = getLocalAttendanceDate();
  const dt = new Date(`${today}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + (Number.isFinite(noticePeriodDays) && noticePeriodDays >= 0 ? noticePeriodDays : 30));
  const lastWorkingDay = dt.toISOString().split('T')[0];
  const reasonText = String(body.reasonText || '').trim();
  if (!reasonText) {
    throw new BadRequestError('Please provide a reason for resignation');
  }

  const { data: existing } = await supabase
    .from('offboarding_workflows')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('employee_id', Number(employee.id))
    .maybeSingle();

  if (existing && ['in_progress', 'active', 'under_review', 'completed'].includes(String(existing.status))) {
    throw new ConflictError('An active or completed separation workflow already exists for your profile');
  }

  const draftData = {
    ...(existing?.draft_data || {}),
    separationType: 'Voluntary Resignation',
    resignationDate: today,
    lastWorkingDay,
    reasonText,
    noticePeriodDays,
    eligibleForRehire: 'Yes',
    submittedByEmployee: true,
  };

  const approvalChain = existing?.approval_chain || [
    { role: 'manager', name: 'Reporting Manager Approval', status: 'pending' },
    { role: 'hr_manager', name: 'HR Manager Clearance', status: 'pending' },
    { role: 'admin', name: 'Operations VP Approval', status: 'pending' },
  ];

  let savedWorkflow: any = null;
  if (existing) {
    const { data: updated, error } = await supabase
      .from('offboarding_workflows')
      .update({
        status: 'in_progress',
        current_stage: 'Manager Review',
        approval_chain: approvalChain,
        draft_data: draftData,
      })
      .eq('id', existing.id)
      .eq('tenant_id', tenantId)
      .select()
      .single();
    if (error) throw new BadRequestError(error.message);
    savedWorkflow = updated;
  } else {
    const { data: inserted, error } = await supabase
      .from('offboarding_workflows')
      .insert({
        tenant_id: tenantId,
        employee_id: Number(employee.id),
        status: 'in_progress',
        current_stage: 'Manager Review',
        approval_chain: approvalChain,
        approval_history: [],
        draft_data: draftData,
      })
      .select()
      .single();
    if (error) throw new BadRequestError(error.message);
    savedWorkflow = inserted;
  }

  await supabase.from('offboarding_audit_logs').insert({
    tenant_id: tenantId,
    workflow_id: savedWorkflow.id,
    employee_id: Number(employee.id),
    stage_name: 'Separation Request',
    action: 'SUBMIT_RESIGNATION',
    performed_by: context.auth?.user.email || authUserId || String(employee.id),
    comments: `Employee submitted voluntary resignation. LWD: ${lastWorkingDay}`,
  });

  return NextResponse.json({ success: true, workflow: savedWorkflow }, { status: 201 });
}, { requireAuth: true });

export const DELETE = withApiHandler(async (_request, context) => {
  const accessToken = context.auth?.accessToken;
  if (!accessToken) throw new BadRequestError('Authorization required');

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const actor = await getCurrentSupabaseActor(accessToken);
  const { data: employee } = await supabase
    .from('employees')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('user_id', actor.authUserId)
    .maybeSingle();

  if (!employee) throw new NotFoundError('No employee profile linked to your account');

  const { data: existing } = await supabase
    .from('offboarding_workflows')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('employee_id', Number(employee.id))
    .maybeSingle();

  if (!existing || existing.status !== 'in_progress') {
    throw new NotFoundError('No active resignation found to withdraw');
  }

  if (!['Separation Request', 'Manager Review'].includes(String(existing.current_stage))) {
    throw new BadRequestError('Resignation cannot be withdrawn after HR clearance has started');
  }

  const { data: updated, error } = await supabase
    .from('offboarding_workflows')
    .update({
      status: 'withdrawn',
      current_stage: 'Separation Request',
    })
    .eq('id', existing.id)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error) throw new BadRequestError(error.message);

  await supabase.from('offboarding_audit_logs').insert({
    tenant_id: tenantId,
    workflow_id: existing.id,
    employee_id: Number(employee.id),
    stage_name: String(existing.current_stage),
    action: 'WITHDRAW_RESIGNATION',
    performed_by: context.auth?.user.email || actor.authUserId,
    comments: 'Employee withdrew resignation request',
  });

  return NextResponse.json({ success: true, workflow: updated });
}, { requireAuth: true });

