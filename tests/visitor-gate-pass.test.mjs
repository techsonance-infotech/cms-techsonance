import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());

const PASS_STATUS = {
  PENDING_APPROVAL: 'Pending Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  CHECKED_IN: 'Checked In',
  CHECKED_OUT: 'Checked Out',
  EXPIRED: 'Expired',
};

const DEFAULT_POLICY = {
  allowedCategories: [
    'Client / Business Meeting',
    'Interview Candidate',
    'Vendor / Supplier',
    'Contractor / Service Provider',
    'Personal Visitor',
    'Official Visitor',
    'Other',
  ],
  requireApproval: true,
  preventSelfApproval: true,
  entryWindowBeforeMinutes: 30,
  entryWindowAfterMinutes: 120,
  maxVisitDurationHours: 12,
  allowWalkIn: true,
  requireWalkInHostApproval: true,
};

function normalizeVisitorPhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+91') && cleaned.length === 13) return cleaned.slice(3);
  if (cleaned.startsWith('91') && cleaned.length === 12) return cleaned.slice(2);
  if (cleaned.startsWith('0') && cleaned.length === 11) return cleaned.slice(1);
  return cleaned;
}

function generateQrToken() {
  return `vgp_${crypto.randomBytes(24).toString('base64url')}`;
}

function computeEffectiveStatus(pass, now = new Date()) {
  if (pass.status === PASS_STATUS.APPROVED && pass.scheduled_end) {
    const end = new Date(pass.scheduled_end);
    if (!Number.isNaN(end.getTime()) && now.getTime() > end.getTime()) {
      return PASS_STATUS.EXPIRED;
    }
  }
  return pass.status;
}

function isOverdueVisitor(pass, now = new Date()) {
  if (pass.status !== PASS_STATUS.CHECKED_IN || !pass.scheduled_end) return false;
  const end = new Date(pass.scheduled_end);
  return !Number.isNaN(end.getTime()) && now.getTime() > end.getTime();
}

function validateApprovalTransition(pass, actorUserId, action, rejectionReason, policy = DEFAULT_POLICY) {
  const effective = computeEffectiveStatus(pass);
  if (effective !== PASS_STATUS.PENDING_APPROVAL) {
    return { ok: false, message: `Cannot ${action.toLowerCase()} a pass with status "${effective}"` };
  }
  if (policy.preventSelfApproval && actorUserId && (pass.host_id === actorUserId || pass.created_by === actorUserId)) {
    return { ok: false, message: 'Employees cannot approve or reject their own visitor invitations' };
  }
  if (action === 'Reject' && (!rejectionReason || !rejectionReason.trim())) {
    return { ok: false, message: 'Rejection reason is required' };
  }
  return { ok: true };
}

function validateCheckInTransition(pass, policy = DEFAULT_POLICY, now = new Date()) {
  const effective = computeEffectiveStatus(pass, now);
  if (effective === PASS_STATUS.CHECKED_IN) {
    return { ok: false, message: 'Visitor is already checked in and marked inside' };
  }
  if (effective === PASS_STATUS.CHECKED_OUT) {
    return { ok: false, message: 'Pass has already been completed and checked out' };
  }
  if (effective === PASS_STATUS.CANCELLED || effective === PASS_STATUS.REJECTED) {
    return { ok: false, message: `Pass is ${effective.toLowerCase()} and cannot be used for entry` };
  }
  if (effective === PASS_STATUS.EXPIRED) {
    return { ok: false, message: 'Pass has expired and is no longer valid for entry' };
  }
  if (effective !== PASS_STATUS.APPROVED) {
    return { ok: false, message: `Pass must be Approved before check-in (current status: ${effective})` };
  }
  const start = new Date(pass.scheduled_start);
  const end = new Date(pass.scheduled_end);
  const earliestAllowed = new Date(start.getTime() - policy.entryWindowBeforeMinutes * 60_000);
  const latestAllowed = new Date(end.getTime() + policy.entryWindowAfterMinutes * 60_000);
  if (now.getTime() < earliestAllowed.getTime()) {
    return { ok: false, message: `Entry is not open yet. Allowed from ${earliestAllowed.toISOString()}` };
  }
  if (now.getTime() > latestAllowed.getTime()) {
    return { ok: false, message: 'Allowed entry window has elapsed for this pass' };
  }
  return { ok: true };
}

function validateCheckOutTransition(pass) {
  if (pass.status === PASS_STATUS.CHECKED_OUT) {
    return { ok: false, message: 'Visitor has already checked out' };
  }
  if (pass.status !== PASS_STATUS.CHECKED_IN) {
    return { ok: false, message: `Cannot check out visitor without an active check-in (status: ${pass.status})` };
  }
  return { ok: true };
}

function resolveVisitorPermissionsForTest(rawRole) {
  const role = String(rawRole || '').toLowerCase();
  const isSecurity = ['security', 'gate_security', 'security_guard', 'security_officer'].includes(role);
  const isAdmin = ['super_admin', 'superadmin', 'admin', 'owner', 'business_owner', 'hr_manager', 'ceo', 'cto'].includes(role);
  const isManager = ['project_manager', 'manager', 'management'].includes(role);

  if (isSecurity) {
    return {
      'visitor.create': false,
      'visitor.view_own': false,
      'visitor.view_all': false,
      'visitor.update': false,
      'visitor.cancel': false,
      'visitor.approve': false,
      'visitor.reject': false,
      'visitor.reports.view': false,
      'visitor.policy.manage': false,
      'gate_security.access': true,
      'gate_security.view_expected': true,
      'gate_security.check_in': true,
      'gate_security.check_out': true,
      'gate_security.walk_in': true,
    };
  }

  return {
    'visitor.create': true,
    'visitor.view_own': true,
    'visitor.view_all': isAdmin || isManager,
    'visitor.update': true,
    'visitor.cancel': true,
    'visitor.approve': isAdmin || isManager,
    'visitor.reject': isAdmin || isManager,
    'visitor.reports.view': isAdmin || isManager,
    'visitor.policy.manage': isAdmin,
    'gate_security.access': isAdmin,
    'gate_security.view_expected': isAdmin,
    'gate_security.check_in': isAdmin,
    'gate_security.check_out': isAdmin,
    'gate_security.walk_in': isAdmin,
  };
}

test('Visitor phone normalization handles +91, 0 prefix, and formatting', () => {
  assert.equal(normalizeVisitorPhone('+91 98765-43210'), '9876543210');
  assert.equal(normalizeVisitorPhone('09876543210'), '9876543210');
  assert.equal(normalizeVisitorPhone('919876543210'), '9876543210');
});

test('Opaque QR token generation is unique and leaks no PII', () => {
  const token1 = generateQrToken();
  const token2 = generateQrToken();
  assert.notEqual(token1, token2);
  assert.ok(token1.startsWith('vgp_'));
  assert.ok(token1.length >= 30);
  assert.ok(!token1.includes('Aarav'));
  assert.ok(!token1.includes('9876543210'));
});

test('Self-approval is blocked and rejection requires a reason', () => {
  const pendingPass = {
    status: PASS_STATUS.PENDING_APPROVAL,
    host_id: 'user-emp-1',
    created_by: 'user-emp-1',
  };

  const selfApprove = validateApprovalTransition(pendingPass, 'user-emp-1', 'Approve', '');
  assert.equal(selfApprove.ok, false);
  assert.match(selfApprove.message, /own visitor invitations/i);

  const rejectWithoutReason = validateApprovalTransition(pendingPass, 'user-mgr-1', 'Reject', '   ');
  assert.equal(rejectWithoutReason.ok, false);
  assert.match(rejectWithoutReason.message, /reason is required/i);

  const validApprove = validateApprovalTransition(pendingPass, 'user-mgr-1', 'Approve', '');
  assert.equal(validApprove.ok, true);

  const validReject = validateApprovalTransition(pendingPass, 'user-mgr-1', 'Reject', 'No meeting scheduled');
  assert.equal(validReject.ok, true);
});

test('Check-in blocks unapproved, cancelled, expired, out-of-window, and duplicate passes', () => {
  const now = new Date('2026-12-03T10:15:00.000Z');
  const start = '2026-12-03T10:00:00.000Z';
  const end = '2026-12-03T12:00:00.000Z';

  assert.equal(
    validateCheckInTransition({ status: PASS_STATUS.PENDING_APPROVAL, scheduled_start: start, scheduled_end: end }, DEFAULT_POLICY, now).ok,
    false
  );
  assert.equal(
    validateCheckInTransition({ status: PASS_STATUS.CANCELLED, scheduled_start: start, scheduled_end: end }, DEFAULT_POLICY, now).ok,
    false
  );
  assert.equal(
    validateCheckInTransition({ status: PASS_STATUS.CHECKED_IN, scheduled_start: start, scheduled_end: end }, DEFAULT_POLICY, now).ok,
    false
  );
  assert.equal(
    validateCheckInTransition(
      { status: PASS_STATUS.APPROVED, scheduled_start: '2026-12-03T06:00:00.000Z', scheduled_end: '2026-12-03T07:00:00.000Z' },
      DEFAULT_POLICY,
      now
    ).ok,
    false
  );
  assert.equal(
    validateCheckInTransition(
      { status: PASS_STATUS.APPROVED, scheduled_start: '2026-12-03T15:00:00.000Z', scheduled_end: '2026-12-03T16:00:00.000Z' },
      DEFAULT_POLICY,
      now
    ).ok,
    false
  );
  assert.equal(
    validateCheckInTransition({ status: PASS_STATUS.APPROVED, scheduled_start: start, scheduled_end: end }, DEFAULT_POLICY, now).ok,
    true
  );
});

test('Check-out requires active check-in and prevents duplicate checkout', () => {
  assert.equal(validateCheckOutTransition({ status: PASS_STATUS.APPROVED }).ok, false);
  assert.equal(validateCheckOutTransition({ status: PASS_STATUS.CHECKED_OUT }).ok, false);
  assert.equal(validateCheckOutTransition({ status: PASS_STATUS.CHECKED_IN }).ok, true);
});

test('Overdue visitor detection flags checked-in passes past scheduled_end', () => {
  const now = new Date('2026-12-03T13:00:00.000Z');
  assert.equal(
    isOverdueVisitor({ status: PASS_STATUS.CHECKED_IN, scheduled_end: '2026-12-03T12:00:00.000Z' }, now),
    true
  );
  assert.equal(
    isOverdueVisitor({ status: PASS_STATUS.CHECKED_OUT, scheduled_end: '2026-12-03T12:00:00.000Z' }, now),
    false
  );
});

test('RBAC isolates Security role from Visitor Management, Approvals, Policies, and Reports', () => {
  const secPerms = resolveVisitorPermissionsForTest('security');
  assert.equal(secPerms['gate_security.access'], true);
  assert.equal(secPerms['gate_security.view_expected'], true);
  assert.equal(secPerms['gate_security.check_in'], true);
  assert.equal(secPerms['gate_security.check_out'], true);
  assert.equal(secPerms['gate_security.walk_in'], true);

  assert.equal(secPerms['visitor.create'], false);
  assert.equal(secPerms['visitor.view_own'], false);
  assert.equal(secPerms['visitor.view_all'], false);
  assert.equal(secPerms['visitor.approve'], false);
  assert.equal(secPerms['visitor.reject'], false);
  assert.equal(secPerms['visitor.reports.view'], false);
  assert.equal(secPerms['visitor.policy.manage'], false);

  const empPerms = resolveVisitorPermissionsForTest('employee');
  assert.equal(empPerms['visitor.create'], true);
  assert.equal(empPerms['visitor.view_own'], true);
  assert.equal(empPerms['visitor.cancel'], true);
  assert.equal(empPerms['visitor.approve'], false);
  assert.equal(empPerms['gate_security.check_in'], false);

  const mgrPerms = resolveVisitorPermissionsForTest('project_manager');
  assert.equal(mgrPerms['visitor.approve'], true);
  assert.equal(mgrPerms['visitor.reject'], true);
  assert.equal(mgrPerms['visitor.policy.manage'], false);
});

test('Repository RBAC, sidebar, and API endpoints enforce Security role isolation and walk-in approval', () => {
  const sidebar = fs.readFileSync(path.join(ROOT, 'src/components/dashboard/sidebar.tsx'), 'utf8');
  const visitorsNavLine = sidebar.split('\n').find((l) => l.includes("href: '/dashboard/visitors'"));
  const gateNavLine = sidebar.split('\n').find((l) => l.includes("href: '/dashboard/gate-security'"));
  assert.ok(visitorsNavLine && !visitorsNavLine.includes("'security'"), 'Visitor Passes nav must exclude security role');
  assert.ok(gateNavLine && gateNavLine.includes("'security'"), 'Gate Security nav must include security role');

  const walkInRoute = fs.readFileSync(path.join(ROOT, 'src/app/api/gate-security/walk-in/route.ts'), 'utf8');
  assert.ok(walkInRoute.includes('PASS_STATUS.PENDING'), 'Walk-in route must default to Pending Approval');
  assert.ok(walkInRoute.includes('requireWalkInHostApproval'), 'Walk-in route must respect requireWalkInHostApproval');

  const migration = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261202_visitor_gate_pass_rbac.sql'),
    'utf8'
  );
  assert.ok(migration.includes('visitor_policies'), 'Migration must create visitor_policies');
  assert.ok(migration.includes('visitor_visit_logs'), 'Migration must create visitor_visit_logs');
  assert.ok(!migration.includes('id_proof_number'), 'Migration must not store raw ID proof numbers');
});
