import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError } from '@/server/http/errors';
import { getAdminRouteSupabase } from '@/server/supabase/route-helpers';
import { resolveVisitorPermissions } from '@/server/visitors/permissions';
import { normalizeVisitorPhone } from '@/server/validation/visitors';
import {
  PASS_STATUS,
  computeEffectiveStatus,
  getVisitorPolicy,
  isOverdueVisitor,
  validateCheckInTransition,
  validateCheckOutTransition,
} from '@/server/visitors/service';

export const POST = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const perms = resolveVisitorPermissions(user);
  if (!perms['gate_security.access']) {
    throw new ForbiddenError('Gate Security access required');
  }

  const body = await request.json();
  const queryText = String(body.qrToken || body.passNumber || body.query || '').trim();
  if (!queryText) {
    throw new BadRequestError('Enter a QR code, pass number, or visitor mobile number');
  }

  const supabase = getAdminRouteSupabase();
  const now = new Date();
  const policy = await getVisitorPolicy(supabase, tenantId);

  // 1. Direct lookup by qr_code_token or pass_number
  let { data: matches } = await supabase
    .from('visitor_passes')
    .select('*, visitors(full_name, phone, company), host:host_id(first_name, last_name)')
    .eq('tenant_id', tenantId)
    .or(`qr_code_token.eq.${queryText},pass_number.ilike.${queryText}`)
    .order('created_at', { ascending: false })
    .limit(5);

  // 2. Fallback lookup by visitor mobile number
  if (!matches || matches.length === 0) {
    const normalizedPhone = normalizeVisitorPhone(queryText);
    const { data: visRows } = await supabase
      .from('visitors')
      .select('id')
      .eq('tenant_id', tenantId)
      .or(`phone.eq.${queryText},phone.eq.${normalizedPhone}`)
      .limit(5);

    const visIds = (visRows || []).map((v: any) => v.id);
    if (visIds.length > 0) {
      const { data: byPhone } = await supabase
        .from('visitor_passes')
        .select('*, visitors(full_name, phone, company), host:host_id(first_name, last_name)')
        .eq('tenant_id', tenantId)
        .in('visitor_id', visIds)
        .order('scheduled_start', { ascending: false })
        .limit(5);
      matches = byPhone || [];
    }
  }

  if (!matches || matches.length === 0) {
    return NextResponse.json({
      success: true,
      found: false,
      valid: false,
      message: 'No visitor pass found matching that QR token, pass number, or mobile number.',
    });
  }

  const pass = matches[0];
  const effectiveStatus = computeEffectiveStatus(pass, now);

  let canCheckIn = false;
  let canCheckOut = false;
  let checkInMessage = '';

  try {
    validateCheckInTransition({ pass, policy, now });
    canCheckIn = perms['gate_security.check_in'];
    checkInMessage = 'Valid pass — ready for check-in';
  } catch (err: any) {
    checkInMessage = err.message;
  }

  try {
    validateCheckOutTransition({ pass });
    canCheckOut = perms['gate_security.check_out'];
  } catch {}

  const valid =
    effectiveStatus === PASS_STATUS.APPROVED ||
    pass.status === PASS_STATUS.CHECKED_IN;

  return NextResponse.json({
    success: true,
    found: true,
    valid,
    canCheckIn,
    canCheckOut,
    validationMessage: canCheckOut ? 'Visitor is currently inside — ready for check-out' : checkInMessage,
    pass: {
      id: pass.id,
      passNumber: pass.pass_number,
      visitorName: pass.visitors?.full_name || 'Visitor',
      mobileNumber: pass.visitors?.phone || '',
      company: pass.visitors?.company || '',
      visitorType: pass.visitor_type,
      purpose: pass.purpose,
      hostName: pass.host ? `${pass.host.first_name || ''} ${pass.host.last_name || ''}`.trim() : 'Host',
      hostDepartment: pass.host_department || '',
      scheduledStart: pass.scheduled_start,
      scheduledEnd: pass.scheduled_end,
      visitorCount: pass.visitor_count || 1,
      vehicleNumber: pass.vehicle_number || '',
      idProofType: pass.id_proof_type || 'None',
      idVerificationStatus: pass.id_verification_status || 'pending',
      isWalkIn: Boolean(pass.is_walk_in),
      status: pass.status,
      effectiveStatus,
      overdue: isOverdueVisitor(pass, now),
      checkInAt: pass.check_in_at,
      checkOutAt: pass.check_out_at,
    },
  });
}, { requireAuth: true });

