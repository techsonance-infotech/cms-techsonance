import type { AuthContext } from '@/server/auth/session';
import { mapAppRoleToUserRole } from '@/server/rbac/mapper';
import { ForbiddenError } from '@/server/http/errors';

export type VisitorPermissionKey =
  | 'visitor.create'
  | 'visitor.view_own'
  | 'visitor.view_all'
  | 'visitor.update'
  | 'visitor.cancel'
  | 'visitor.approve'
  | 'visitor.reject'
  | 'visitor.reports.view'
  | 'visitor.policy.manage'
  | 'gate_security.access'
  | 'gate_security.view_expected'
  | 'gate_security.check_in'
  | 'gate_security.check_out'
  | 'gate_security.walk_in';

export type VisitorPermissionMap = Record<VisitorPermissionKey, boolean>;

const SECURITY_RAW_ROLES = new Set([
  'security',
  'gate_security',
  'security_guard',
  'security_officer',
]);

export function isSecurityUser(user: { role?: string; rawRole?: string } | null | undefined): boolean {
  if (!user) return false;
  const raw = String(user.rawRole || user.role || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (SECURITY_RAW_ROLES.has(raw)) return true;
  return mapAppRoleToUserRole(raw) === 'security';
}

export function resolveVisitorPermissions(authUser: AuthContext['user'] | { role?: string; rawRole?: string } | null | undefined): VisitorPermissionMap {
  const empty: VisitorPermissionMap = {
    'visitor.create': false,
    'visitor.view_own': false,
    'visitor.view_all': false,
    'visitor.update': false,
    'visitor.cancel': false,
    'visitor.approve': false,
    'visitor.reject': false,
    'visitor.reports.view': false,
    'visitor.policy.manage': false,
    'gate_security.access': false,
    'gate_security.view_expected': false,
    'gate_security.check_in': false,
    'gate_security.check_out': false,
    'gate_security.walk_in': false,
  };

  if (!authUser) return empty;

  const rawRole = String(authUser.rawRole || authUser.role || '').toLowerCase().trim().replace(/[\s-]+/g, '_');

  // 1. Dedicated Security Role: ONLY Gate Security capabilities
  if (isSecurityUser(authUser)) {
    return {
      ...empty,
      'gate_security.access': true,
      'gate_security.view_expected': true,
      'gate_security.check_in': true,
      'gate_security.check_out': true,
      'gate_security.walk_in': true,
    };
  }

  // 2. SuperAdmin / Admin: full Visitor Management + Gate Security + Policy Management
  if (
    authUser.role === 'SuperAdmin' ||
    authUser.role === 'Admin' ||
    ['superadmin', 'super_admin', 'admin', 'owner', 'business_owner', 'ceo', 'cto', 'hr_manager'].includes(rawRole)
  ) {
    return {
      'visitor.create': true,
      'visitor.view_own': true,
      'visitor.view_all': true,
      'visitor.update': true,
      'visitor.cancel': true,
      'visitor.approve': true,
      'visitor.reject': true,
      'visitor.reports.view': true,
      'visitor.policy.manage': true,
      'gate_security.access': true,
      'gate_security.view_expected': true,
      'gate_security.check_in': true,
      'gate_security.check_out': true,
      'gate_security.walk_in': true,
    };
  }

  // 3. Manager: can view all, approve/reject, view reports, create/cancel own
  if (authUser.role === 'Manager' || ['manager', 'project_manager', 'hr_executive'].includes(rawRole)) {
    return {
      ...empty,
      'visitor.create': true,
      'visitor.view_own': true,
      'visitor.view_all': true,
      'visitor.update': true,
      'visitor.cancel': true,
      'visitor.approve': true,
      'visitor.reject': true,
      'visitor.reports.view': true,
    };
  }

  // 4. Viewer / Client: no visitor or gate security access
  if (authUser.role === 'Viewer' || rawRole === 'client' || rawRole === 'viewer') {
    return empty;
  }

  // 5. Regular Employee: create & manage own invitations only
  return {
    ...empty,
    'visitor.create': true,
    'visitor.view_own': true,
    'visitor.update': true,
    'visitor.cancel': true,
  };
}

export function assertVisitorPermission(
  authUser: AuthContext['user'] | { role?: string; rawRole?: string } | null | undefined,
  permission: VisitorPermissionKey
): VisitorPermissionMap {
  const perms = resolveVisitorPermissions(authUser);
  if (!perms[permission]) {
    throw new ForbiddenError(`Missing required permission: ${permission}`);
  }
  return perms;
}

