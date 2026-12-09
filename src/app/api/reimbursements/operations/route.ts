import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, resolveActorUuid } from '@/server/supabase/route-helpers';
import { normalizeAppRole } from '@/server/auth/rbac';

// GET handler: Relational queries for reimbursement claims, category breakdown, project mapping, and billable status
export const GET = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;

  if (!tenantId) throw new BadRequestError('Tenant ID missing');

  const normalizedRole = normalizeAppRole(user.role);
  const rawRole = (user.rawRole || user.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');

  const isSuperAdmin =
    normalizedRole === 'SuperAdmin' ||
    ['superadmin', 'super_admin'].includes(rawRole);

  const isAdmin =
    normalizedRole === 'Admin' ||
    ['admin', 'hr_manager', 'hr_executive', 'owner', 'tenant_owner', 'business_owner', 'cms_administrator', 'management', 'ceo', 'cto', 'accountant', 'finance'].includes(rawRole);

  const isManager =
    normalizedRole === 'Manager' ||
    ['manager', 'project_manager'].includes(rawRole);

  const isSuperAdminOrAdmin = isSuperAdmin || isAdmin;
  const canApprove = isSuperAdminOrAdmin || isManager;
  const canSettle = isSuperAdminOrAdmin || ['finance', 'accountant'].includes(rawRole);

  const supabase = getAdminRouteSupabase();

  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const selfUuid = await resolveActorUuid(context, supabase);

  // 1. Relational Query: Users & Employees
  let usersList: any[] = [];
  try {
    const { data } = await supabase
      .from('users')
      .select('id, legacy_user_id, first_name, last_name, email, role')
      .eq('tenant_id', tenantId);
    if (data) usersList = data;
  } catch (err) {
    console.warn('Users query info:', err);
  }

  // Ensure current logged-in user is in usersList if resolved by selfUuid
  if (selfUuid && !usersList.some((u: any) => String(u.id) === String(selfUuid))) {
    try {
      const { data: directUser } = await supabase
        .from('users')
        .select('id, legacy_user_id, first_name, last_name, email, role')
        .eq('id', selfUuid)
        .maybeSingle();
      if (directUser) usersList.push(directUser);
    } catch {}
  }

  let employees: any[] = [];
  try {
    const { data } = await supabase
      .from('employees')
      .select('id, user_id, department, branch, designation, status')
      .eq('tenant_id', tenantId);
    if (data) employees = data;
  } catch (err) {
    console.warn('Employees query info:', err);
  }

  const empMap = new Map();
  employees.forEach((e: any) => {
    if (e.user_id) empMap.set(String(e.user_id), e);
    if (e.id) empMap.set(String(e.id), e);
  });

  // Current logged-in user lookup in usersList
  const currentUserRecord = usersList.find((u: any) =>
    (selfUuid && String(u.id) === String(selfUuid)) ||
    (user.providerUserId && String(u.id) === String(user.providerUserId)) ||
    (u.legacy_user_id && user.id && Number(u.legacy_user_id) === Number(user.id)) ||
    (user.email && u.email?.toLowerCase() === user.email.toLowerCase()) ||
    (user.id && String(u.id) === String(user.id))
  );

  const currentEmpData = currentUserRecord
    ? (empMap.get(String(currentUserRecord.id)) || (currentUserRecord.legacy_user_id ? empMap.get(String(currentUserRecord.legacy_user_id)) : null))
    : null;

  interface EmployeeRosterMember {
    id: string;
    employeeTableId?: string | null;
    name: string;
    email: string;
    department: string;
    designation: string;
  }

  const resolvedSelfId = selfUuid || (currentUserRecord?.id ? String(currentUserRecord.id) : (user.providerUserId && UUID_REGEX.test(user.providerUserId) ? user.providerUserId : null));

  const currentEmployee: EmployeeRosterMember = {
    id: resolvedSelfId || (currentUserRecord ? String(currentUserRecord.id) : String(user.id || 'current-user')),
    employeeTableId: currentEmpData?.id ? String(currentEmpData.id) : null,
    name: currentUserRecord
      ? `${currentUserRecord.first_name || ''} ${currentUserRecord.last_name || ''}`.trim() || currentUserRecord.email
      : `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || 'Current Employee',
    email: currentUserRecord?.email || user.email || '',
    department: currentEmpData?.department || 'General Operations',
    designation: currentEmpData?.designation || (user.role ? String(user.role).toUpperCase() : 'Staff Member')
  };

  const userMap = new Map();
  usersList.forEach((u: any) => {
    userMap.set(String(u.id), u);
    if (u.legacy_user_id) userMap.set(String(u.legacy_user_id), u);
  });

  const employeeRoster: EmployeeRosterMember[] = usersList.map((u: any) => {
    const emp = empMap.get(String(u.id)) || (u.legacy_user_id ? empMap.get(String(u.legacy_user_id)) : null);
    return {
      id: String(u.id),
      employeeTableId: emp?.id ? String(emp.id) : null,
      name: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email || 'Employee',
      email: u.email || '',
      department: emp?.department || 'General Operations',
      designation: emp?.designation || (u.role ? String(u.role).toUpperCase() : 'Staff Member')
    };
  });

  // Ensure current employee is present at the front of roster
  if (employeeRoster.length === 0 || !employeeRoster.some(e => e.id === currentEmployee.id)) {
    employeeRoster.unshift(currentEmployee);
  }

  // Fetch real projects from DB
  let projectsList: string[] = [];
  try {
    const { data: prjData } = await supabase
      .from('projects')
      .select('id, name')
      .eq('tenant_id', tenantId);
    if (prjData && prjData.length > 0) {
      projectsList = prjData.map((p: any) => p.name).filter(Boolean);
    }
  } catch {}
  if (projectsList.length === 0) {
    projectsList = ['Enterprise SaaS Portal', 'AI Workflow Engine', 'Cloud Infrastructure Upgrade', 'Mobile Banking App', 'Internal Operations & Admin'];
  }

  // 2. Remove any previously auto-seeded mock claims (CLM-10492, CLM-10518, etc.) from DB
  const SEED_CODES = ['CLM-10492', 'CLM-10518', 'CLM-10564', 'CLM-10602'];
  try {
    await supabase
      .from('reimbursement_claims')
      .delete()
      .eq('tenant_id', tenantId)
      .in('claim_code', SEED_CODES);
  } catch (cleanErr) {
    console.warn('Seed cleanup info:', cleanErr);
  }

  // 3. Query Claims from DB `reimbursement_claims`
  let dbClaims: any[] = [];
  try {
    let query = supabase
      .from('reimbursement_claims')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('expense_date', { ascending: false });

    // RBAC: If regular employee, filter strictly to claims submitted by / for themselves
    // CRITICAL: Strictly filter to VALID UUIDs only to avoid PostgreSQL "invalid input syntax for type uuid" error
    if (!canApprove) {
      const candidateUuids = [
        selfUuid,
        currentUserRecord?.id ? String(currentUserRecord.id) : null,
        currentEmpData?.user_id ? String(currentEmpData.user_id) : null,
        currentEmployee.id && UUID_REGEX.test(currentEmployee.id) ? String(currentEmployee.id) : null,
        user.providerUserId && UUID_REGEX.test(user.providerUserId) ? String(user.providerUserId) : null,
        (user as any).id && typeof (user as any).id === 'string' && UUID_REGEX.test((user as any).id) ? String((user as any).id) : null
      ].filter(id => id && UUID_REGEX.test(id)) as string[];

      const validMatchUuids = Array.from(new Set(candidateUuids));

      if (validMatchUuids.length > 0) {
        query = query.in('user_id', validMatchUuids);
      } else if (selfUuid) {
        query = query.eq('user_id', selfUuid);
      }
    }

    const { data, error: queryErr } = await query;
    if (queryErr) {
      console.error('Reimbursement claims DB query error:', queryErr);
    }
    if (data) dbClaims = data;
  } catch (err) {
    console.warn('Reimbursement claims DB query info:', err);
  }

  const claims = dbClaims.map((c: any) => {
    const targetUser = userMap.get(c.user_id);
    const empName = targetUser
      ? `${targetUser.first_name || ''} ${targetUser.last_name || ''}`.trim()
      : (c.user_id === currentEmployee.id ? currentEmployee.name : 'Employee');
    const empEmail = targetUser?.email || (c.user_id === currentEmployee.id ? currentEmployee.email : '');

    return {
      id: c.id,
      userId: c.user_id,
      claimCode: c.claim_code,
      employeeName: empName,
      employeeEmail: empEmail,
      category: c.category || 'Travel',
      title: c.title,
      expenseDate: c.expense_date,
      amount: parseFloat(c.amount) || 0,
      taxAmount: parseFloat(c.tax_amount) || 0,
      currency: c.currency || 'INR',
      gstinVatNumber: c.gstin_vat_number || '',
      projectName: c.project_name || 'Enterprise SaaS Portal',
      isBillable: !!c.is_billable,
      merchantName: c.merchant_name || '',
      receiptUrl: c.receipt_url || '',
      ocrScanned: !!c.ocr_scanned,
      isDuplicateFlagged: !!c.is_duplicate_flagged,
      fraudRiskScore: c.fraud_risk_score || 'Low',
      budgetApproved: !!c.budget_approved,
      status: c.status,
      notes: c.notes || '',
      createdAt: c.created_at
    };
  });

  // Summary Metrics
  const totalClaimed = claims.reduce((sum, c) => sum + c.amount, 0);
  const totalBillableAmount = claims.filter(c => c.isBillable).reduce((sum, c) => sum + c.amount, 0);
  const totalApproved = claims.filter(c => c.status === 'Approved' || c.status === 'Paid').reduce((sum, c) => sum + c.amount, 0);
  const totalTaxClaimed = claims.reduce((sum, c) => sum + c.taxAmount, 0);
  const pendingApprovalsCount = claims.filter(c => c.status === 'Submitted' || c.status === 'Under_Review').length;

  return NextResponse.json({
    success: true,
    userRole: rawRole || normalizedRole.toLowerCase(),
    normalizedRole,
    isSuperAdminOrAdmin,
    canApprove,
    canSettle,
    currentUserId: currentEmployee.id,
    currentEmployee,
    employeeRoster: canApprove ? employeeRoster : [currentEmployee],
    projects: projectsList,
    summaryStats: {
      totalClaimedAmount: totalClaimed,
      totalBillableAmount,
      totalApprovedAmount: totalApproved,
      totalTaxClaimed,
      pendingApprovals: pendingApprovalsCount,
      ocrScanAccuracy: claims.length > 0
        ? `${Math.round((claims.filter((c) => Boolean(c.ocrScanned)).length / claims.length) * 100)}%`
        : '0%',
      fraudRiskCount: claims.filter(c => c.fraudRiskScore === 'High' || c.isDuplicateFlagged).length
    },
    claims
  });
}, { requireAuth: true });

// POST handler: Creates a new Expense Claim with Project Selection & Billable/Non-Billable status
export const POST = withApiHandler(async (request, context) => {
  const payload = await request.json();
  const {
    userId,
    category = 'Travel',
    title,
    expenseDate,
    amount,
    currency = 'INR',
    taxAmount = 0,
    gstinVatNumber = '',
    projectName = 'Enterprise SaaS Portal',
    isBillable = true,
    merchantName = '',
    receiptUrl = '',
    notes = ''
  } = payload;

  if (!title || !amount || !expenseDate) {
    throw new BadRequestError('Title, Amount, and Expense Date are required');
  }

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

  const supabase = getAdminRouteSupabase();

  // Resolve valid user UUID
  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const selfUuid = await resolveActorUuid(context, supabase);
  let targetUserUuid: string | null = null;

  // RBAC: Regular employees can only submit expenses under their own identity
  if (!canApprove) {
    targetUserUuid = selfUuid || (userId && UUID_REGEX.test(userId) ? userId : null);
  } else if (userId && UUID_REGEX.test(userId)) {
    targetUserUuid = userId;
  } else {
    targetUserUuid = selfUuid;
  }

  if (!targetUserUuid) {
    throw new BadRequestError('Unable to resolve a valid employee user ID');
  }

  const numAmount = parseFloat(amount) || 0;
  if (numAmount <= 0) {
    throw new BadRequestError('Claim amount must be greater than zero');
  }
  const parsedExpenseDate = new Date(expenseDate);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  if (Number.isNaN(parsedExpenseDate.getTime()) || parsedExpenseDate > endOfToday) {
    throw new BadRequestError('Expense date cannot be in the future');
  }

  const effectiveBillable = canApprove ? !!isBillable : false;
  const effectiveTaxAmount = canApprove ? (parseFloat(taxAmount) || 0) : 0;
  const effectiveGstin = canApprove ? gstinVatNumber.trim() : '';
  const isHighRisk = numAmount > 50000;
  const claimCode = `CLM-${Math.floor(Math.random() * 90000 + 10000)}`;

  const { data, error } = await supabase.from('reimbursement_claims').insert({
    tenant_id: tenantId,
    user_id: targetUserUuid,
    claim_code: claimCode,
    category,
    title: title.trim(),
    expense_date: expenseDate,
    amount: numAmount,
    currency: currency || 'INR',
    tax_amount: effectiveTaxAmount,
    gstin_vat_number: effectiveGstin,
    project_name: (projectName || 'General / Non-Project').trim(),
    is_billable: effectiveBillable,
    merchant_name: merchantName.trim() || 'Merchant',
    receipt_url: receiptUrl,
    ocr_scanned: false,
    is_duplicate_flagged: false,
    fraud_risk_score: isHighRisk ? 'High' : 'Low',
    budget_approved: true,
    status: 'Submitted',
    notes: notes.trim()
  }).select().single();

  if (error) {
    console.error('Reimbursement claim insert error:', error);
    throw error;
  }

  // Notify admins/managers/finance of new reimbursement claim
  try {
    const { data: approvers } = await supabase
      .from('users')
      .select('id, role')
      .eq('tenant_id', tenantId);
    const approverIds = (approvers || [])
      .filter((u: any) =>
        ['admin', 'super_admin', 'superadmin', 'hr_manager', 'project_manager', 'manager', 'accountant', 'finance', 'ceo', 'cto', 'owner', 'business_owner'].includes(
          String(u.role || '').toLowerCase()
        ) && String(u.id) !== String(targetUserUuid)
      )
      .map((u: any) => u.id)
      .slice(0, 10);

    if (approverIds.length > 0) {
      await supabase.from('notifications').insert(
        approverIds.map((uid: string) => ({
          tenant_id: tenantId,
          user_id: uid,
          title: `New Expense Claim: ${claimCode}`,
          message: `${title.trim()} (₹${numAmount.toLocaleString('en-IN')}) submitted for approval.`,
          type: 'info',
          link: '/dashboard/reimbursements?tab=approvals',
        }))
      );
    }
  } catch {
    // non-fatal notification
  }

  return NextResponse.json({
    success: true,
    claimCode,
    data,
    message: `Expense claim ${claimCode} (₹${numAmount.toLocaleString()}) for project "${projectName}" submitted successfully!`,
    isHighRisk,
    timestamp: new Date().toISOString()
  }, { status: 201 });
}, { requireAuth: true });

export const DELETE = withApiHandler(async (request, context) => {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const claimCode = searchParams.get('claimCode');

  if (!id && !claimCode) throw new BadRequestError('Claim ID or claimCode is required');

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

  const supabase = getAdminRouteSupabase();

  let query = supabase.from('reimbursement_claims').delete().eq('tenant_id', tenantId);
  if (id) {
    query = query.eq('id', id);
  } else if (claimCode) {
    query = query.eq('claim_code', claimCode);
  }

  // If regular employee, only allow deleting their own submitted claim
  if (!canApprove) {
    const selfUuid = await resolveActorUuid(context, supabase);
    if (selfUuid) {
      query = query.eq('user_id', selfUuid).eq('status', 'Submitted');
    }
  }

  const { error } = await query;

  if (error) throw error;

  return NextResponse.json({
    success: true,
    message: 'Expense claim deleted successfully'
  });
}, { requireAuth: true });

// PUT handler: Edit & Resubmit a Submitted/Rejected claim (Employee) or adjust Finance fields (Admin)
export const PUT = withApiHandler(async (request, context) => {
  const payload = await request.json();
  const { id, category, title, expenseDate, amount, projectName, merchantName, receiptUrl, notes, taxAmount, gstinVatNumber, isBillable } = payload;

  if (!id) throw new BadRequestError('Claim id is required');

  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant ID missing');

  const normalizedRole = normalizeAppRole(user.role);
  const rawRole = (user.rawRole || user.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  const canApprove =
    normalizedRole === 'SuperAdmin' ||
    normalizedRole === 'Admin' ||
    normalizedRole === 'Manager' ||
    ['superadmin', 'super_admin', 'admin', 'hr_manager', 'hr_executive', 'owner', 'tenant_owner', 'accountant', 'finance', 'manager', 'project_manager'].includes(rawRole);

  const supabase = getAdminRouteSupabase();
  const selfUuid = await resolveActorUuid(context, supabase);

  const { data: existing, error: fetchErr } = await supabase
    .from('reimbursement_claims')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();

  if (fetchErr || !existing) throw new NotFoundError('Reimbursement claim not found');

  if (!canApprove) {
    if (String(existing.user_id) !== String(selfUuid)) {
      throw new BadRequestError('You can only edit your own reimbursement claims');
    }
    if (!['Submitted', 'Rejected'].includes(existing.status)) {
      throw new BadRequestError('Approved or Paid claims cannot be edited');
    }
  }

  const numAmount = amount !== undefined ? parseFloat(amount) : Number(existing.amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    throw new BadRequestError('Claim amount must be greater than zero');
  }

  const updates: Record<string, any> = {
    ...(category !== undefined ? { category } : {}),
    ...(title !== undefined ? { title: String(title).trim() } : {}),
    ...(expenseDate !== undefined ? { expense_date: expenseDate } : {}),
    amount: numAmount,
    ...(projectName !== undefined ? { project_name: String(projectName).trim() || 'General / Non-Project' } : {}),
    ...(merchantName !== undefined ? { merchant_name: String(merchantName).trim() || 'Merchant' } : {}),
    ...(receiptUrl !== undefined ? { receipt_url: receiptUrl } : {}),
    ...(notes !== undefined ? { notes: String(notes).trim() } : {}),
    fraud_risk_score: numAmount > 50000 ? 'High' : 'Low',
  };

  if (canApprove) {
    if (taxAmount !== undefined) updates.tax_amount = parseFloat(taxAmount) || 0;
    if (gstinVatNumber !== undefined) updates.gstin_vat_number = String(gstinVatNumber).trim();
    if (isBillable !== undefined) updates.is_billable = Boolean(isBillable);
  } else if (existing.status === 'Rejected') {
    // Resubmitting a rejected claim resets it to Submitted for fresh review
    updates.status = 'Submitted';
    updates.approver_id = null;
  }

  const { data: updated, error: updateErr } = await supabase
    .from('reimbursement_claims')
    .update(updates)
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (updateErr) throw updateErr;

  return NextResponse.json({
    success: true,
    data: updated,
    message: existing.status === 'Rejected' ? 'Claim updated and resubmitted for approval!' : 'Claim updated successfully!',
  });
}, { requireAuth: true });
