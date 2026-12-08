import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError } from '@/server/http/errors';
import { getAdminRouteSupabase, resolveActorUuid } from '@/server/supabase/route-helpers';
import { normalizeAppRole } from '@/server/auth/rbac';

export const POST = withApiHandler(async (request, context) => {
  const payload = await request.json();
  const {
    claimIds = [],
    action = 'approve', // 'approve', 'settle_batch', 'reject', 'sync_payroll'
    comments = '',
  } = payload;

  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant ID missing');

  const normalizedRole = normalizeAppRole(user.role);
  const rawRole = (user.rawRole || user.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');

  const isSuperAdminOrAdmin =
    normalizedRole === 'SuperAdmin' ||
    normalizedRole === 'Admin' ||
    ['superadmin', 'super_admin', 'admin', 'hr_manager', 'hr_executive', 'owner', 'tenant_owner', 'accountant', 'finance'].includes(rawRole);

  const canApprove = isSuperAdminOrAdmin || normalizedRole === 'Manager' || ['manager', 'project_manager'].includes(rawRole);

  if (!canApprove) {
    throw new ForbiddenError('Access Denied: Only Managers, Finance, and Administrators can review or settle expense claims.');
  }

  const supabase = getAdminRouteSupabase();
  const actorUuid = await resolveActorUuid(context, supabase);

  if (!Array.isArray(claimIds) || claimIds.length === 0) {
    throw new BadRequestError('Claim IDs list is required');
  }

  const { data: targetClaims, error: fetchErr } = await supabase
    .from('reimbursement_claims')
    .select('id, user_id, claim_code, title, amount, status, notes')
    .in('id', claimIds)
    .eq('tenant_id', tenantId);

  if (fetchErr) throw fetchErr;
  const claims = targetClaims || [];
  if (claims.length === 0) {
    throw new BadRequestError('No matching reimbursement claims found');
  }

  // Handle 1-Click Batch Settlement (only Approved claims can be marked Paid)
  if (action === 'settle_batch') {
    const eligible = claims.filter((c: any) => c.status === 'Approved');
    if (eligible.length === 0) {
      throw new BadRequestError('Only Approved claims can be settled and marked as Paid.');
    }
    const eligibleIds = eligible.map((c: any) => c.id);
    const batchCode = `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 900 + 100)}`;

    const { error: settleErr } = await supabase
      .from('reimbursement_claims')
      .update({
        status: 'Paid',
        approver_id: actorUuid,
      })
      .in('id', eligibleIds)
      .eq('tenant_id', tenantId);

    if (settleErr) throw settleErr;

    try {
      await supabase.from('reimbursement_batches').insert({
        tenant_id: tenantId,
        batch_code: batchCode,
        total_claims_count: eligibleIds.length,
        settled_by: actorUuid,
      });
    } catch {
      // optional batch table
    }

    try {
      await supabase.from('notifications').insert(
        eligible.map((c: any) => ({
          tenant_id: tenantId,
          user_id: c.user_id,
          title: `Reimbursement Paid: ${c.claim_code}`,
          message: `Your claim "${c.title}" (₹${Number(c.amount || 0).toLocaleString('en-IN')}) has been settled in ${batchCode}.`,
          type: 'success',
          link: '/dashboard/reimbursements',
        }))
      );
    } catch {
      // non-fatal
    }

    return NextResponse.json({
      success: true,
      batchCode,
      settledCount: eligibleIds.length,
      message: `Batch Settlement ${batchCode} executed! ${eligibleIds.length} approved claim(s) marked as Paid.`,
      timestamp: new Date().toISOString(),
    });
  }

  // Handle Payroll Sync: add approved claim amounts into current month's draft/generated payroll bonuses
  if (action === 'sync_payroll') {
    const eligible = claims.filter((c: any) => c.status === 'Approved');
    if (eligible.length === 0) {
      throw new BadRequestError('Select at least one Approved claim to sync to Payroll.');
    }

    const now = new Date();
    const monthName = now.toLocaleString('en-US', { month: 'long' });
    const yearNum = now.getFullYear();
    let syncedCount = 0;

    for (const c of eligible) {
      const { data: emp } = await supabase
        .from('employees')
        .select('id')
        .eq('user_id', c.user_id)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (emp?.id) {
        const { data: payRow } = await supabase
          .from('payroll')
          .select('id, bonuses, net_salary, status')
          .eq('employee_id', emp.id)
          .eq('tenant_id', tenantId)
          .eq('month', monthName)
          .eq('year', yearNum)
          .maybeSingle();

        if (payRow && String(payRow.status).toLowerCase() !== 'paid') {
          const added = Number(c.amount || 0);
          const nextBonuses = Number(payRow.bonuses || 0) + added;
          const nextNet = Number(payRow.net_salary || 0) + added;
          await supabase
            .from('payroll')
            .update({ bonuses: nextBonuses, net_salary: nextNet })
            .eq('id', payRow.id)
            .eq('tenant_id', tenantId);
        }
      }

      await supabase
        .from('reimbursement_claims')
        .update({
          status: 'Paid',
          approver_id: actorUuid,
          notes: c.notes ? `${c.notes} | Synced to ${monthName} ${yearNum} Payroll` : `Synced to ${monthName} ${yearNum} Payroll`,
        })
        .eq('id', c.id)
        .eq('tenant_id', tenantId);

      syncedCount++;
    }

    return NextResponse.json({
      success: true,
      syncedCount,
      message: `${syncedCount} approved claim(s) synced to ${monthName} ${yearNum} payroll & marked Paid.`,
      timestamp: new Date().toISOString(),
    });
  }

  // Standard Approve / Reject
  const trimmedReason = String(comments || '').trim();
  if (action === 'reject' && !trimmedReason) {
    throw new BadRequestError('Rejection reason is required when rejecting a claim');
  }

  // Block self-approval / self-rejection
  const selfOwned = claims.some((c: any) => actorUuid && String(c.user_id) === String(actorUuid));
  if (selfOwned) {
    throw new ForbiddenError('Employees and managers cannot approve or reject their own expense claims.');
  }

  const newStatus = action === 'approve' ? 'Approved' : 'Rejected';

  for (const c of claims) {
    const updatedNotes =
      action === 'reject'
        ? `[Rejected: ${trimmedReason}]${c.notes ? ` — ${c.notes}` : ''}`
        : trimmedReason
          ? `${c.notes ? `${c.notes} | ` : ''}[Approved: ${trimmedReason}]`
          : c.notes;

    const { error: updErr } = await supabase
      .from('reimbursement_claims')
      .update({
        status: newStatus,
        approver_id: actorUuid,
        notes: updatedNotes || null,
      })
      .eq('id', c.id)
      .eq('tenant_id', tenantId);

    if (updErr) throw updErr;
  }

  // Notify employees
  try {
    await supabase.from('notifications').insert(
      claims.map((c: any) => ({
        tenant_id: tenantId,
        user_id: c.user_id,
        title: `Expense Claim ${newStatus}: ${c.claim_code}`,
        message:
          action === 'approve'
            ? `Your claim "${c.title}" (₹${Number(c.amount || 0).toLocaleString('en-IN')}) was approved.`
            : `Your claim "${c.title}" was rejected: ${trimmedReason}. You can edit and resubmit it.`,
        type: action === 'approve' ? 'success' : 'warning',
        link: '/dashboard/reimbursements',
      }))
    );
  } catch {
    // non-fatal
  }

  return NextResponse.json({
    success: true,
    status: newStatus,
    updatedCount: claims.length,
    message: `${claims.length} claim(s) marked as ${newStatus}.`,
    timestamp: new Date().toISOString(),
  });
}, { requireAuth: true });
