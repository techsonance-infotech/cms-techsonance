import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor, resolveTenantId } from '@/server/supabase/route-helpers';

export const POST = withApiHandler(async (request, context) => {
  const accessToken = context.auth?.accessToken;
  if (!accessToken) throw new BadRequestError('Authorization required');

  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const actor = await getCurrentSupabaseActor(accessToken);
  const body = await request.json();
  const employeeId = Number(body.employeeId);
  const workflowId = body.workflowId ? Number(body.workflowId) : null;

  if (!employeeId || Number.isNaN(employeeId)) {
    throw new BadRequestError('Valid employeeId is required');
  }

  const { data: employee, error: empErr } = await supabase
    .from('employees')
    .select('id, user_id, employee_id, status')
    .eq('tenant_id', tenantId)
    .eq('id', employeeId)
    .maybeSingle();

  if (empErr || !employee) {
    throw new NotFoundError('Employee not found');
  }

  if (employee.user_id && String(employee.user_id) === String(actor.authUserId)) {
    throw new ForbiddenError('You cannot revoke access for your own account');
  }

  const logs: string[] = [];
  const now = new Date().toISOString();

  // 1. Mark employee status inactive
  const { error: empUpdateErr } = await supabase
    .from('employees')
    .update({ status: 'inactive', updated_at: now })
    .eq('tenant_id', tenantId)
    .eq('id', employeeId);

  if (empUpdateErr) throw new BadRequestError(empUpdateErr.message);
  logs.push(`[CMS Employee] Set employee #${employee.employee_id || employeeId} status to inactive`);

  // 2. Deactivate CMS user login
  let deactivatedUser = false;
  if (employee.user_id) {
    const { error: userUpdateErr } = await supabase
      .from('users')
      .update({ is_active: false, updated_at: now })
      .eq('id', employee.user_id);

    if (!userUpdateErr) {
      deactivatedUser = true;
      logs.push('[CMS Login] Disabled user account (users.is_active = false)');
    } else {
      logs.push(`[CMS Login] Note: could not update users table (${userUpdateErr.message})`);
    }
  } else {
    logs.push('[CMS Login] No linked user account found on employee record');
  }

  // 3. Revoke active NFC tags assigned to employee
  const { data: activeTags } = await supabase
    .from('nfc_tags')
    .select('id, tag_uid')
    .eq('tenant_id', tenantId)
    .eq('employee_id', employeeId)
    .eq('status', 'active');

  let revokedNfcCount = 0;
  if (activeTags && activeTags.length > 0) {
    const { error: tagErr } = await supabase
      .from('nfc_tags')
      .update({ status: 'inactive' })
      .eq('tenant_id', tenantId)
      .eq('employee_id', employeeId)
      .eq('status', 'active');

    if (!tagErr) {
      revokedNfcCount = activeTags.length;
      logs.push(`[NFC Access Badge] Deactivated ${revokedNfcCount} active NFC card(s)`);
    }
  } else {
    logs.push('[NFC Access Badge] No active NFC cards assigned to revoke');
  }

  // 4. Audit log
  if (workflowId) {
    await supabase.from('offboarding_audit_logs').insert({
      tenant_id: tenantId,
      workflow_id: workflowId,
      employee_id: employeeId,
      stage_name: 'IT Deprovisioning',
      action: 'REVOKE_ACCESS',
      performed_by: context.auth?.user.email || actor.authUserId,
      comments: logs.join(' | '),
    });
  }

  logs.push('✅ CMS access revocation complete.');

  return NextResponse.json({
    success: true,
    deactivatedEmployee: true,
    deactivatedUser,
    revokedNfcCount,
    logs,
  });
}, { requireAuth: true, roles: ['Admin', 'SuperAdmin', 'Manager'] });

