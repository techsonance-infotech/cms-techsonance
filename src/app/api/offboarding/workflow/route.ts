import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError } from '@/server/http/errors';
import { getAdminRouteSupabase } from '@/server/supabase/route-helpers';

export const GET = withApiHandler(async (request, context) => {
  const tenantId = context.auth?.user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const searchParams = new URL(request.url).searchParams;
  const employeeId = searchParams.get('employeeId');
  const listMode = searchParams.get('list');

  const supabase = getAdminRouteSupabase();

  if (listMode === 'summary' && !employeeId) {
    const { data: summaries, error: sumErr } = await supabase
      .from('offboarding_workflows')
      .select('employee_id, status, current_stage, updated_at')
      .eq('tenant_id', tenantId);
    if (sumErr) throw new BadRequestError(sumErr.message);
    return NextResponse.json({ workflows: summaries || [] });
  }

  if (!employeeId) throw new BadRequestError('employeeId query param is required');

  // Find workflow
  let { data: workflow, error } = await supabase
    .from('offboarding_workflows')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('employee_id', Number(employeeId))
    .maybeSingle();

  if (error) throw new BadRequestError(error.message);

  // Auto-initialize offboarding workflow instance if not present
  if (!workflow) {
    const { data: newWorkflow, error: initError } = await supabase
      .from('offboarding_workflows')
      .insert({
        tenant_id: tenantId,
        employee_id: Number(employeeId),
        status: 'draft',
        current_stage: 'Separation Request',
        approval_chain: [
          { role: 'manager', name: 'Reporting Manager Approval', status: 'pending' },
          { role: 'hr_manager', name: 'HR Manager Clearance', status: 'pending' },
          { role: 'admin', name: 'Operations VP Approval', status: 'pending' }
        ],
        approval_history: [],
        draft_data: {}
      })
      .select()
      .single();

    if (initError) throw new BadRequestError(initError.message);
    workflow = newWorkflow;

    // Log audit entry
    await supabase.from('offboarding_audit_logs').insert({
      tenant_id: tenantId,
      workflow_id: workflow.id,
      employee_id: Number(employeeId),
      stage_name: 'Separation Request',
      action: 'INITIALIZE',
      performed_by: 'System Auto-Trigger',
      ip_address: '127.0.0.1',
      device_info: 'Server Background Thread'
    });
  }

  // Also fetch audits
  const { data: audits } = await supabase
    .from('offboarding_audit_logs')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('employee_id', Number(employeeId))
    .order('created_at', { ascending: false });

  return NextResponse.json({
    workflow,
    auditLogs: audits || []
  });
}, { requireAuth: true, roles: ['Admin', 'SuperAdmin', 'Manager'] });

export const POST = withApiHandler(async (request, context) => {
  const tenantId = context.auth?.user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const body = await request.json();
  const { employeeId, status, currentStage, approvalChain, draftData } = body;
  if (!employeeId) throw new BadRequestError('employeeId is required');

  const supabase = getAdminRouteSupabase();
  const { data, error } = await supabase
    .from('offboarding_workflows')
    .insert({
      tenant_id: tenantId,
      employee_id: Number(employeeId),
      status: status || 'draft',
      current_stage: currentStage || 'Separation Request',
      approval_chain: approvalChain || [
        { role: 'manager', name: 'Reporting Manager Approval', status: 'pending' },
        { role: 'hr_manager', name: 'HR Manager Clearance', status: 'pending' },
        { role: 'admin', name: 'Operations VP Approval', status: 'pending' }
      ],
      approval_history: [],
      draft_data: draftData || {}
    })
    .select()
    .single();

  if (error) throw new BadRequestError(error.message);

  // Log Audit
  await supabase.from('offboarding_audit_logs').insert({
    tenant_id: tenantId,
    workflow_id: data.id,
    employee_id: Number(employeeId),
    stage_name: currentStage || 'Separation Request',
    action: 'CREATE',
    performed_by: context.auth?.user.email || 'Admin User',
    ip_address: '127.0.0.1',
    device_info: 'HR Separation Administration Portal'
  });

  return NextResponse.json(data);
}, { requireAuth: true, roles: ['Admin', 'SuperAdmin', 'Manager'] });

export const PUT = withApiHandler(async (request, context) => {
  const tenantId = context.auth?.user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const body = await request.json();
  const { id, status, currentStage, approvalChain, approvalHistory, draftData, comments, action, performedBy } = body;
  if (!id) throw new BadRequestError('Workflow id is required');

  const supabase = getAdminRouteSupabase();

  // Get previous workflow state for audit log comparison
  const { data: prevWorkflow } = await supabase
    .from('offboarding_workflows')
    .select('*')
    .eq('id', Number(id))
    .eq('tenant_id', tenantId)
    .single();

  const OFFBOARDING_STAGES = [
    'Separation Request',
    'Manager Review',
    'HR Review',
    'Knowledge Transfer',
    'Project Handover',
    'Asset Recovery',
    'IT Deprovisioning',
    'Finance Clearance',
    'Exit Interview',
    'Document Handover',
    'Alumni Conversion',
  ];

  const prevIdx = prevWorkflow?.current_stage
    ? OFFBOARDING_STAGES.indexOf(String(prevWorkflow.current_stage))
    : -1;
  const nextIdx = currentStage ? OFFBOARDING_STAGES.indexOf(String(currentStage)) : -1;
  const isRollback = prevIdx !== -1 && nextIdx !== -1 && nextIdx < prevIdx;

  const updateFields: any = {};
  if (status !== undefined) updateFields.status = status;
  if (currentStage !== undefined) updateFields.current_stage = currentStage;
  if (approvalChain !== undefined) updateFields.approval_chain = approvalChain;
  if (approvalHistory !== undefined) updateFields.approval_history = approvalHistory;
  if (draftData !== undefined) updateFields.draft_data = draftData;

  if (approvalChain === undefined && Array.isArray(prevWorkflow?.approval_chain)) {
    if (isRollback) {
      updateFields.approval_chain = prevWorkflow.approval_chain.map((step: any) => {
        if (nextIdx <= 1) {
          return { ...step, status: 'pending' };
        }
        if (nextIdx === 2 && (step.role === 'hr_manager' || step.role === 'admin')) {
          return { ...step, status: 'pending' };
        }
        return step;
      });
    } else if (nextIdx >= 2 || status === 'completed') {
      updateFields.approval_chain = prevWorkflow.approval_chain.map((step: any) => {
        if (status === 'completed' || currentStage === 'Alumni Conversion') {
          return { ...step, status: 'approved' };
        }
        if (nextIdx >= 3 && (step.role === 'manager' || step.role === 'hr_manager')) {
          return { ...step, status: 'approved' };
        }
        if (nextIdx >= 2 && step.role === 'manager') {
          return { ...step, status: 'approved' };
        }
        return step;
      });
    }
  }
  updateFields.updated_at = new Date().toISOString();

  const { data: updatedWorkflow, error } = await supabase
    .from('offboarding_workflows')
    .update(updateFields)
    .eq('id', Number(id))
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error) throw new BadRequestError(error.message);

  // Log Audit trail
  await supabase.from('offboarding_audit_logs').insert({
    tenant_id: tenantId,
    workflow_id: Number(id),
    employee_id: updatedWorkflow.employee_id,
    stage_name: currentStage || prevWorkflow?.current_stage || 'offboarding',
    action: action || 'UPDATE',
    previous_value: prevWorkflow ? JSON.stringify({ status: prevWorkflow.status, stage: prevWorkflow.current_stage }) : undefined,
    new_value: JSON.stringify({ status: updatedWorkflow.status, stage: updatedWorkflow.current_stage }),
    performed_by: performedBy || context.auth?.user.email || 'System Account',
    ip_address: '127.0.0.1',
    device_info: comments || 'Workflow lifecycle updated'
  });

  // Event Broker: If stage transitioned, publish a domain event in offboarding_events
  if (currentStage && prevWorkflow && prevWorkflow.current_stage !== currentStage) {
    let eventType = 'StageTransitioned';
    if (currentStage === 'Manager Review') eventType = 'SeparationRequested';
    if (currentStage === 'HR Review') eventType = 'ResignationSubmitted';
    if (currentStage === 'Knowledge Transfer') eventType = 'ResignationApproved';
    if (currentStage === 'Asset Recovery') eventType = 'KnowledgeTransferCompleted';
    if (currentStage === 'IT Deprovisioning') eventType = 'AssetRecoveryInitiated';
    if (currentStage === 'Finance Clearance') eventType = 'AccountsDeprovisioned';
    if (currentStage === 'Exit Interview') eventType = 'FinanceApproved';
    if (currentStage === 'Document Handover') eventType = 'ExitInterviewCompleted';
    if (currentStage === 'Alumni Conversion') eventType = 'EmployeeDeactivated';
    if (status === 'completed') eventType = 'OffboardingCompleted';

    await supabase.from('offboarding_events').insert({
      tenant_id: tenantId,
      workflow_id: Number(id),
      event_type: eventType,
      payload: {
        employeeId: updatedWorkflow.employee_id,
        stage: currentStage,
        status: status,
        updatedAt: new Date().toISOString()
      },
      processed_status: 'processed'
    });
  }

  // Automatically revoke CMS login, employee status, and NFC tags when offboarding completes
  if (status === 'completed' && updatedWorkflow?.employee_id) {
    const empId = Number(updatedWorkflow.employee_id);
    const now = new Date().toISOString();
    const { data: emp } = await supabase
      .from('employees')
      .select('id, user_id')
      .eq('tenant_id', tenantId)
      .eq('id', empId)
      .maybeSingle();

    if (emp) {
      await supabase
        .from('employees')
        .update({ status: 'inactive', updated_at: now })
        .eq('tenant_id', tenantId)
        .eq('id', empId);

      if (emp.user_id) {
        await supabase
          .from('users')
          .update({ is_active: false, updated_at: now })
          .eq('id', emp.user_id);
      }

      await supabase
        .from('nfc_tags')
        .update({ status: 'inactive' })
        .eq('tenant_id', tenantId)
        .eq('employee_id', empId)
        .eq('status', 'active');
    }
  } else if (isRollback && nextIdx < 6 && updatedWorkflow?.employee_id) {
    // Re-activate employee & CMS login when rolling back before IT Deprovisioning
    const empId = Number(updatedWorkflow.employee_id);
    const now = new Date().toISOString();
    const { data: emp } = await supabase
      .from('employees')
      .select('id, user_id')
      .eq('tenant_id', tenantId)
      .eq('id', empId)
      .maybeSingle();

    if (emp) {
      await supabase
        .from('employees')
        .update({ status: 'active', updated_at: now })
        .eq('tenant_id', tenantId)
        .eq('id', empId);

      if (emp.user_id) {
        await supabase
          .from('users')
          .update({ is_active: true, updated_at: now })
          .eq('id', emp.user_id);
      }
    }
  }

  return NextResponse.json(updatedWorkflow);
}, { requireAuth: true, roles: ['Admin', 'SuperAdmin', 'Manager'] });
