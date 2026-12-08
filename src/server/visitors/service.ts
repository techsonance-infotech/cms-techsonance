import crypto from 'crypto';
import { BadRequestError, ConflictError, ForbiddenError } from '@/server/http/errors';
import { DEFAULT_VISITOR_TYPES } from '@/server/validation/visitors';

export const PASS_STATUS = {
  PENDING: 'Pending Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  CHECKED_IN: 'Checked In',
  CHECKED_OUT: 'Checked Out',
  EXPIRED: 'Expired',
} as const;

export interface VisitorPolicyConfig {
  allowedCategories: string[];
  requireApproval: boolean;
  preventSelfApproval: boolean;
  entryWindowBeforeMinutes: number;
  entryWindowAfterMinutes: number;
  maxVisitDurationHours: number;
  allowWalkIn: boolean;
  requireWalkInHostApproval: boolean;
}

export const DEFAULT_VISITOR_POLICY: VisitorPolicyConfig = {
  allowedCategories: [...DEFAULT_VISITOR_TYPES],
  requireApproval: true,
  preventSelfApproval: true,
  entryWindowBeforeMinutes: 30,
  entryWindowAfterMinutes: 120,
  maxVisitDurationHours: 12,
  allowWalkIn: true,
  requireWalkInHostApproval: true,
};

/**
 * Generates a unique human-readable pass number (e.g. VGP-2026-482910).
 */
export function generatePassNumber(now = new Date()): string {
  const yr = now.getFullYear();
  const num = crypto.randomInt(100000, 999999);
  return `VGP-${yr}-${num}`;
}

/**
 * Generates an opaque, cryptographically secure QR token (36 chars, zero PII).
 */
export function generateQrToken(): string {
  return `VGP.${crypto.randomBytes(16).toString('hex')}`;
}

/**
 * Computes effective status accounting for expired scheduled windows.
 */
export function computeEffectiveStatus(pass: { status: string; scheduled_end?: string | null }, now = new Date()): string {
  if (!pass) return PASS_STATUS.EXPIRED;
  const st = pass.status === 'Pre-Registered' ? PASS_STATUS.PENDING : pass.status;
  if ((st === PASS_STATUS.PENDING || st === PASS_STATUS.APPROVED) && pass.scheduled_end) {
    const end = new Date(pass.scheduled_end);
    if (!isNaN(end.getTime()) && now.getTime() > end.getTime()) {
      return PASS_STATUS.EXPIRED;
    }
  }
  return st;
}

export function isOverdueVisitor(pass: { status: string; scheduled_end?: string | null }, now = new Date()): boolean {
  if (pass.status !== PASS_STATUS.CHECKED_IN || !pass.scheduled_end) return false;
  const end = new Date(pass.scheduled_end);
  return !isNaN(end.getTime()) && now.getTime() > end.getTime();
}

export function validateVisitAgainstPolicy(
  scheduledStart: Date,
  scheduledEnd: Date,
  visitorType: string,
  policy: VisitorPolicyConfig
): void {
  if (isNaN(scheduledStart.getTime()) || isNaN(scheduledEnd.getTime())) {
    throw new BadRequestError('Invalid visit date or time');
  }
  if (scheduledEnd.getTime() <= scheduledStart.getTime()) {
    throw new BadRequestError('Expected departure time must be later than arrival time');
  }
  const durationHours = (scheduledEnd.getTime() - scheduledStart.getTime()) / (1000 * 60 * 60);
  if (durationHours > policy.maxVisitDurationHours) {
    throw new BadRequestError(`Visit duration cannot exceed ${policy.maxVisitDurationHours} hours per company policy`);
  }
  if (
    policy.allowedCategories.length > 0 &&
    !policy.allowedCategories.some((c) => c.toLowerCase() === visitorType.toLowerCase())
  ) {
    throw new BadRequestError(`Visitor type "${visitorType}" is not enabled in visitor policy`);
  }
}

export function validateApprovalTransition(params: {
  pass: {
    status: string;
    host_id?: string | null;
    created_by?: string | null;
    scheduled_end?: string | null;
  };
  actorUserId: string;
  action: 'Approve' | 'Reject';
  rejectionReason?: string | null;
  preventSelfApproval?: boolean;
  now?: Date;
}): void {
  const { pass, actorUserId, action, rejectionReason, preventSelfApproval = true, now = new Date() } = params;

  if (
    preventSelfApproval &&
    (String(pass.host_id || '') === String(actorUserId) || String(pass.created_by || '') === String(actorUserId))
  ) {
    throw new ForbiddenError('Employees cannot approve or reject their own visitor invitations');
  }

  const effectiveStatus = computeEffectiveStatus(pass, now);
  if (effectiveStatus === PASS_STATUS.CANCELLED) {
    throw new ConflictError('Cancelled invitations cannot be approved or rejected');
  }
  if (effectiveStatus === PASS_STATUS.EXPIRED) {
    throw new ConflictError('Expired invitations cannot be approved or rejected');
  }
  if (effectiveStatus !== PASS_STATUS.PENDING) {
    throw new ConflictError(`Invitation has already been processed (current status: ${effectiveStatus})`);
  }

  if (action === 'Reject' && (!rejectionReason || rejectionReason.trim().length < 3)) {
    throw new BadRequestError('A rejection reason is required');
  }
}

export function validateCheckInTransition(params: {
  pass: {
    status: string;
    scheduled_start?: string | null;
    scheduled_end?: string | null;
    check_in_at?: string | null;
  };
  policy?: VisitorPolicyConfig;
  now?: Date;
}): void {
  const { pass, policy = DEFAULT_VISITOR_POLICY, now = new Date() } = params;

  if (pass.check_in_at || pass.status === PASS_STATUS.CHECKED_IN) {
    throw new ConflictError('Visitor is already checked in');
  }
  if (pass.status === PASS_STATUS.CHECKED_OUT) {
    throw new ConflictError('Visitor has already checked out; pass is completed');
  }

  const effectiveStatus = computeEffectiveStatus(pass, now);
  if (effectiveStatus === PASS_STATUS.CANCELLED) {
    throw new ConflictError('This visitor pass has been cancelled');
  }
  if (effectiveStatus === PASS_STATUS.REJECTED) {
    throw new ConflictError('This visitor pass was rejected');
  }
  if (effectiveStatus === PASS_STATUS.EXPIRED) {
    throw new ConflictError('This visitor pass has expired');
  }
  if (effectiveStatus !== PASS_STATUS.APPROVED) {
    throw new ConflictError(`Visitor pass must be Approved before check-in (current status: ${effectiveStatus})`);
  }

  if (pass.scheduled_start) {
    const start = new Date(pass.scheduled_start);
    const earliestEntry = new Date(start.getTime() - policy.entryWindowBeforeMinutes * 60_000);
    if (now.getTime() < earliestEntry.getTime()) {
      throw new ConflictError(
        `Entry is only permitted within ${policy.entryWindowBeforeMinutes} minutes before scheduled arrival`
      );
    }
  }

  if (pass.scheduled_end) {
    const end = new Date(pass.scheduled_end);
    const latestEntry = new Date(end.getTime() + policy.entryWindowAfterMinutes * 60_000);
    if (now.getTime() > latestEntry.getTime()) {
      throw new ConflictError('Visit window has closed; pass is no longer valid for entry');
    }
  }
}

export function validateCheckOutTransition(params: {
  pass: {
    status: string;
    check_in_at?: string | null;
    check_out_at?: string | null;
  };
}): void {
  const { pass } = params;
  if (pass.check_out_at || pass.status === PASS_STATUS.CHECKED_OUT) {
    throw new ConflictError('Visitor has already checked out');
  }
  if (pass.status !== PASS_STATUS.CHECKED_IN || !pass.check_in_at) {
    throw new ConflictError('Visitor must be checked in before checking out');
  }
}

export async function getVisitorPolicy(supabase: any, tenantId: string): Promise<VisitorPolicyConfig> {
  try {
    const { data } = await supabase
      .from('visitor_policies')
      .select('*')
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (!data) return { ...DEFAULT_VISITOR_POLICY };

    return {
      allowedCategories: Array.isArray(data.allowed_categories) && data.allowed_categories.length > 0
        ? data.allowed_categories
        : [...DEFAULT_VISITOR_TYPES],
      requireApproval: data.require_approval ?? true,
      preventSelfApproval: data.prevent_self_approval ?? true,
      entryWindowBeforeMinutes: Number(data.entry_window_before_minutes ?? 30),
      entryWindowAfterMinutes: Number(data.entry_window_after_minutes ?? 120),
      maxVisitDurationHours: Number(data.max_visit_duration_hours ?? 12),
      allowWalkIn: data.allow_walk_in ?? true,
      requireWalkInHostApproval: data.require_walk_in_host_approval ?? true,
    };
  } catch {
    return { ...DEFAULT_VISITOR_POLICY };
  }
}

export async function recordVisitorAudit(
  supabase: any,
  params: {
    tenantId: string;
    passId: string;
    actorUserId: string | null;
    action: string;
    previousStatus?: string | null;
    newStatus?: string | null;
    gateLocation?: string | null;
    remarks?: string | null;
    metadata?: Record<string, any>;
    path?: string;
  }
): Promise<void> {
  const now = new Date().toISOString();
  try {
    await supabase.from('visitor_visit_logs').insert({
      tenant_id: params.tenantId,
      pass_id: params.passId,
      actor_user_id: params.actorUserId,
      action: params.action,
      previous_status: params.previousStatus ?? null,
      new_status: params.newStatus ?? null,
      gate_location: params.gateLocation ?? null,
      remarks: params.remarks ?? null,
      metadata: params.metadata ?? {},
      created_at: now,
    });
  } catch (err) {
    console.warn('visitor_visit_logs insert warning:', err);
  }

  try {
    await supabase.from('audit_logs').insert({
      tenant_id: params.tenantId,
      actor_user_id: params.actorUserId,
      action: `VISITOR_${params.action.toUpperCase()}`,
      resource_type: 'visitor_pass',
      resource_id: params.passId,
      method: 'POST',
      path: params.path || '/api/visitors',
      details: {
        previousStatus: params.previousStatus ?? null,
        newStatus: params.newStatus ?? null,
        gateLocation: params.gateLocation ?? null,
        remarks: params.remarks ?? null,
        ...(params.metadata ?? {}),
      },
      created_at: now,
    });
  } catch (err) {
    console.warn('audit_logs insert warning:', err);
  }
}

export async function notifyVisitorUsers(
  supabase: any,
  params: {
    tenantId: string;
    userIds: Array<string | null | undefined>;
    title: string;
    message: string;
    type?: 'info' | 'success' | 'warning' | 'error';
    link?: string;
  }
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(
      params.userIds.filter(
        (id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)
      )
    )
  );
  if (uniqueIds.length === 0) return;

  const now = new Date().toISOString();
  try {
    await supabase.from('notifications').insert(
      uniqueIds.map((uid) => ({
        tenant_id: params.tenantId,
        user_id: uid,
        title: params.title,
        message: params.message,
        type: params.type || 'info',
        link: params.link || '/dashboard/visitors',
        is_read: false,
        created_at: now,
      }))
    );
  } catch (err) {
    console.warn('Visitor notification dispatch warning:', err);
  }
}

