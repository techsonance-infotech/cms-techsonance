import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor, resolveTenantId } from '@/server/supabase/route-helpers';
import { listSupabaseProfilesByAuthIds } from '@/server/supabase/users';
import { normalizeAppRole } from '@/server/auth/rbac';
import { getLocalAttendanceDate, getPolicyForEmployee, isWeeklyOffDate } from '@/server/attendance/engine';

function addDaysToDateStr(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().split('T')[0];
}

export const GET = withApiHandler(async (_request, context) => {
  const user = context.auth!.user;
  const accessToken = context.auth?.accessToken;
  if (!accessToken) throw new BadRequestError('Authorization required');

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const actor = await getCurrentSupabaseActor(accessToken);
  const normalizedRole = normalizeAppRole(user.role);
  const rawRole = (user.rawRole || user.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  const canApprove =
    normalizedRole === 'SuperAdmin' ||
    normalizedRole === 'Admin' ||
    normalizedRole === 'Manager' ||
    ['superadmin', 'super_admin', 'admin', 'hr_manager', 'hr_executive', 'owner', 'tenant_owner', 'manager', 'project_manager'].includes(rawRole);

  const { data: selfEmp } = await supabase
    .from('employees')
    .select('id, user_id, department')
    .eq('tenant_id', tenantId)
    .eq('user_id', actor.authUserId)
    .maybeSingle();

  const today = getLocalAttendanceDate();

  let query = supabase
    .from('comp_off_requests')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (!canApprove) {
    if (!selfEmp?.id) {
      return NextResponse.json({
        success: true,
        requests: [],
        balance: 0,
        expiringSoon: 0,
        eligibleWorkedDates: [],
        canApprove,
      });
    }
    query = query.eq('employee_id', selfEmp.id);
  }

  const { data: rows, error } = await query;
  if (error) throw error;

  const requestRows = (rows || []).map((r: any) => {
    const isExpired = r.status === 'approved' && r.expires_at < today;
    return {
      ...r,
      effectiveStatus: isExpired ? 'expired' : r.status,
    };
  });

  // Enrich with employee names when admin/manager views all
  const empIds = Array.from(new Set(requestRows.map((r: any) => Number(r.employee_id)).filter(Boolean)));
  const empNameMap = new Map<number, string>();
  if (empIds.length > 0) {
    const { data: emps } = await supabase
      .from('employees')
      .select('id, user_id')
      .eq('tenant_id', tenantId)
      .in('id', empIds);
    const profiles = await listSupabaseProfilesByAuthIds(
      (emps || []).map((e: any) => String(e.user_id)),
      { accessToken, tenantId, useAdmin: true }
    );
    for (const e of emps || []) {
      const p = profiles.get(String(e.user_id));
      empNameMap.set(Number(e.id), `${p?.first_name ?? ''} ${p?.last_name ?? ''}`.trim() || p?.email || `Emp #${e.id}`);
    }
  }

  const enriched = requestRows.map((r: any) => ({
    ...r,
    employeeName: empNameMap.get(Number(r.employee_id)) || `Employee #${r.employee_id}`,
  }));

  // Compute self Comp-Off balance & eligible worked weekend/holiday dates
  const myRequests = selfEmp?.id
    ? enriched.filter((r: any) => Number(r.employee_id) === Number(selfEmp.id))
    : [];
  const soonDate = addDaysToDateStr(today, 30);

  let balance = 0;
  let expiringSoon = 0;
  for (const r of myRequests) {
    if (r.effectiveStatus === 'approved') {
      balance += Number(r.days || 0);
      if (r.expires_at <= soonDate) {
        expiringSoon += Number(r.days || 0);
      }
    }
  }

  let eligibleWorkedDates: string[] = [];
  if (selfEmp?.id) {
    const policy = await getPolicyForEmployee(supabase, tenantId, Number(selfEmp.id));
    const claimedDates = new Set(
      myRequests.filter((r: any) => r.status !== 'rejected').map((r: any) => String(r.worked_date))
    );
    const { data: recentAttendance } = await supabase
      .from('attendance_records')
      .select('date, status')
      .eq('tenant_id', tenantId)
      .eq('employee_id', selfEmp.id)
      .in('status', ['present', 'late', 'half_day'])
      .order('date', { ascending: false })
      .limit(30);

    const { data: holidays } = await supabase
      .from('company_holidays')
      .select('date')
      .eq('tenant_id', tenantId);
    const holidaySet = new Set((holidays || []).map((h: any) => String(h.date)));

    eligibleWorkedDates = (recentAttendance || [])
      .map((a: any) => String(a.date))
      .filter(
        (d: string) =>
          !claimedDates.has(d) &&
          (isWeeklyOffDate(d, policy.weekly_off_days) || holidaySet.has(d))
      );
  }

  return NextResponse.json({
    success: true,
    requests: enriched,
    balance,
    expiringSoon,
    eligibleWorkedDates,
    canApprove,
  });
}, { requireAuth: true });

export const POST = withApiHandler(async (request, context) => {
  const accessToken = context.auth?.accessToken;
  if (!accessToken) throw new BadRequestError('Authorization required');

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const actor = await getCurrentSupabaseActor(accessToken);
  const { data: selfEmp } = await supabase
    .from('employees')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('user_id', actor.authUserId)
    .maybeSingle();

  if (!selfEmp?.id) {
    throw new NotFoundError('No employee profile linked to your account');
  }

  const body = await request.json();
  const workedDate = String(body.workedDate || '').trim();
  const days = Number(body.days ?? 1);
  const reason = String(body.reason || '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(workedDate)) {
    throw new BadRequestError('Valid workedDate (YYYY-MM-DD) is required');
  }
  const today = getLocalAttendanceDate();
  if (workedDate > today) {
    throw new BadRequestError('Worked date cannot be in the future');
  }
  if (![0.5, 1, 1.0].includes(days)) {
    throw new BadRequestError('Comp-Off days must be 0.5 or 1.0');
  }
  if (!reason) {
    throw new BadRequestError('Reason for Comp-Off is required');
  }

  const { data: existing } = await supabase
    .from('comp_off_requests')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('employee_id', selfEmp.id)
    .eq('worked_date', workedDate)
    .neq('status', 'rejected')
    .maybeSingle();

  if (existing) {
    throw new ConflictError('A Comp-Off request already exists for this date');
  }

  const expiresAt = addDaysToDateStr(workedDate, 90);

  const { data: created, error } = await supabase
    .from('comp_off_requests')
    .insert({
      tenant_id: tenantId,
      employee_id: selfEmp.id,
      worked_date: workedDate,
      days,
      reason,
      status: 'pending',
      expires_at: expiresAt,
    })
    .select('*')
    .single();

  if (error) throw error;

  return NextResponse.json({ success: true, data: created }, { status: 201 });
}, { requireAuth: true });

export const PATCH = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const accessToken = context.auth?.accessToken;
  if (!accessToken) throw new BadRequestError('Authorization required');

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const actor = await getCurrentSupabaseActor(accessToken);
  const normalizedRole = normalizeAppRole(user.role);
  const rawRole = (user.rawRole || user.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  const canApprove =
    normalizedRole === 'SuperAdmin' ||
    normalizedRole === 'Admin' ||
    normalizedRole === 'Manager' ||
    ['superadmin', 'super_admin', 'admin', 'hr_manager', 'hr_executive', 'owner', 'tenant_owner', 'manager', 'project_manager'].includes(rawRole);

  if (!canApprove) {
    throw new ForbiddenError('Only managers or admins can approve or reject Comp-Off requests');
  }

  const body = await request.json();
  const { id, action, rejectionReason } = body;
  if (!id || !['approve', 'reject'].includes(action)) {
    throw new BadRequestError('Valid id and action (approve | reject) are required');
  }

  const { data: existing } = await supabase
    .from('comp_off_requests')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (!existing) throw new NotFoundError('Comp-Off request not found');
  if (existing.status !== 'pending') throw new BadRequestError('Comp-Off request is already processed');

  const { data: emp } = await supabase
    .from('employees')
    .select('user_id')
    .eq('id', existing.employee_id)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (emp && String(emp.user_id) === String(actor.authUserId)) {
    throw new ForbiddenError('Employees cannot approve or reject their own Comp-Off requests');
  }

  if (action === 'reject' && !String(rejectionReason || '').trim()) {
    throw new BadRequestError('A rejection reason is required');
  }

  const nextStatus = action === 'approve' ? 'approved' : 'rejected';
  const { data: updated, error } = await supabase
    .from('comp_off_requests')
    .update({
      status: nextStatus,
      approved_by: actor.authUserId,
      approved_at: new Date().toISOString(),
      rejection_reason: action === 'reject' ? String(rejectionReason).trim() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .select('*')
    .single();

  if (error) throw error;

  if (emp?.user_id) {
    await supabase.from('notifications').insert({
      user_id: emp.user_id,
      tenant_id: tenantId,
      title: `Comp-Off ${nextStatus === 'approved' ? 'Approved' : 'Rejected'}`,
      message:
        nextStatus === 'approved'
          ? `Your Comp-Off for ${existing.worked_date} (${existing.days} day) was approved. Valid until ${existing.expires_at}.`
          : `Your Comp-Off for ${existing.worked_date} was rejected. Reason: ${rejectionReason}`,
      type: nextStatus === 'approved' ? 'success' : 'error',
      link: '/dashboard/leaves',
      is_read: false,
      created_at: new Date().toISOString(),
    });
  }

  return NextResponse.json({ success: true, data: updated });
}, { requireAuth: true });

