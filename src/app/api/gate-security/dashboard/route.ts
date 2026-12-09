import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError } from '@/server/http/errors';
import { getAdminRouteSupabase } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { PASS_STATUS, computeEffectiveStatus, isOverdueVisitor } from '@/server/visitors/service';

/**
 * Strips unnecessary internal fields so Security only sees minimal gate-relevant details.
 */
function toSecurityPassView(p: any, now: Date) {
  const effectiveStatus = computeEffectiveStatus(p, now);
  return {
    id: p.id,
    passNumber: p.pass_number,
    visitorName: p.visitors?.full_name || 'Visitor',
    mobileNumber: p.visitors?.phone || '',
    company: p.visitors?.company || '',
    visitorType: p.visitor_type,
    purpose: p.purpose,
    hostName: p.host ? `${p.host.first_name || ''} ${p.host.last_name || ''}`.trim() : 'Host',
    hostDepartment: p.host_department || '',
    scheduledStart: p.scheduled_start,
    scheduledEnd: p.scheduled_end,
    visitorCount: p.visitor_count || 1,
    vehicleNumber: p.vehicle_number || '',
    idProofType: p.id_proof_type || 'None',
    idVerificationStatus: p.id_verification_status || 'pending',
    isWalkIn: Boolean(p.is_walk_in),
    status: p.status,
    effectiveStatus,
    overdue: isOverdueVisitor(p, now),
    checkInAt: p.check_in_at,
    checkOutAt: p.check_out_at,
    checkInGate: p.check_in_gate || null,
    checkOutGate: p.check_out_gate || null,
  };
}

export const GET = withApiHandler(async (_request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['gate_security.access'] || !perms['gate_security.view_expected']) {
    throw new ForbiddenError('Gate Security access required');
  }

  const supabase = getAdminRouteSupabase();
  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);

  const [passesRes, logsRes] = await Promise.all([
    supabase
      .from('visitor_passes')
      .select('*, visitors(full_name, phone, company), host:host_id(first_name, last_name)')
      .eq('tenant_id', tenantId)
      .order('scheduled_start', { ascending: true })
      .limit(200),
    supabase
      .from('visitor_visit_logs')
      .select('id, pass_id, action, previous_status, new_status, gate_location, remarks, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(25),
  ]);

  if (passesRes.error) throw passesRes.error;

  const allPasses = (passesRes.data || []).map((p: any) => toSecurityPassView(p, now));

  const expectedToday = allPasses.filter((p: any) => {
    const start = new Date(p.scheduledStart);
    return (
      p.effectiveStatus === PASS_STATUS.APPROVED &&
      start >= todayStart &&
      start <= todayEnd
    );
  });

  const currentlyInside = allPasses.filter((p: any) => p.status === PASS_STATUS.CHECKED_IN);
  const checkedOutToday = allPasses.filter((p: any) => {
    if (p.status !== PASS_STATUS.CHECKED_OUT || !p.checkOutAt) return false;
    const out = new Date(p.checkOutAt);
    return out >= todayStart && out <= todayEnd;
  });
  const overdueVisitors = currentlyInside.filter((p: any) => p.overdue);
  const pendingWalkIns = allPasses.filter((p: any) => p.isWalkIn && p.effectiveStatus === PASS_STATUS.PENDING);

  return NextResponse.json({
    success: true,
    permissions: perms,
    summary: {
      expectedTodayCount: expectedToday.length,
      currentlyInsideCount: currentlyInside.length,
      checkedOutTodayCount: checkedOutToday.length,
      overdueCount: overdueVisitors.length,
      pendingWalkInsCount: pendingWalkIns.length,
    },
    expectedToday,
    currentlyInside,
    checkedOutToday,
    overdueVisitors,
    pendingWalkIns,
    recentActivity: logsRes.data || [],
  });
}, { requireAuth: true });

