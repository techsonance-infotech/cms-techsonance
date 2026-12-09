import crypto from 'crypto';
import { withApiHandler } from '@/server/http/handler';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
} from '@/server/http/errors';
import { apiSuccess } from '@/server/http/response';
import { attendanceToggleSchema } from '@/server/validation/attendance-admin';
import { getAdminRouteSupabase } from '@/server/supabase/route-helpers';
import { listSupabaseProfilesByAuthIds } from '@/server/supabase/users';
import {
  getPolicyForEmployee,
  getShiftForEmployee,
  applyRounding,
  parseShiftTime,
  getLocalAttendanceDate,
  getPreviousDateStr,
  isWeeklyOffDate,
} from '@/server/attendance/engine';

export const POST = withApiHandler(async (request, context) => {
  const payload = attendanceToggleSchema.parse(await request.json());
  const authHeader = request.headers.get('authorization');
  const accessToken = context.auth?.accessToken;
  const tenantId = context.auth?.user.tenantId;
  if (!accessToken || !tenantId) throw new BadRequestError('Authorization and tenant info required');
  const supabase = getAdminRouteSupabase();
  let finalEmployeeId = payload.employeeId ?? null;
  let checkInMethod = 'manual';

  if (payload.tagUid) {
    const { data: tag } = await supabase
      .from('nfc_tags')
      .select('*')
      .eq('tag_uid', payload.tagUid)
      .eq('tenant_id', tenantId)
      .single();
    if (!tag) throw new NotFoundError('NFC tag not found');
    if (tag.status !== 'active') throw new UnprocessableEntityError('NFC tag is not active');
    if (!tag.employee_id) throw new BadRequestError('NFC tag is not assigned to an employee');
    finalEmployeeId = Number(tag.employee_id);
    checkInMethod = 'nfc';
    await supabase.from('nfc_tags').update({
      last_used_at: new Date().toISOString(),
      reader_id: payload.readerId ?? tag.reader_id,
    })
    .eq('tag_uid', payload.tagUid)
    .eq('tenant_id', tenantId);
  }

  if (!finalEmployeeId) throw new BadRequestError('A valid employee identifier is required');
  const { data: employee } = await supabase
    .from('employees')
    .select('*')
    .eq('id', finalEmployeeId)
    .eq('tenant_id', tenantId)
    .single();
  if (!employee) throw new NotFoundError('Employee not found');
  const profiles = await listSupabaseProfilesByAuthIds([String(employee.user_id)], { 
    useAdmin: true, 
    tenantId 
  });
  const profile = profiles.get(String(employee.user_id));
  const employeeView = {
    id: Number(employee.id),
    name: `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim(),
    email: profile?.email ?? null,
    department: employee.department,
    photoUrl: profile?.avatar_url ?? null,
  };

  const nowDate = new Date();
  const today = getLocalAttendanceDate(nowDate);
  const yesterday = getPreviousDateStr(today);
  const now = nowDate.toISOString();

  const policy = await getPolicyForEmployee(supabase, tenantId, finalEmployeeId);
  const isWeekend = isWeeklyOffDate(today, policy.weekly_off_days);

  // 1. Try to find an active checkout in BOTH regular records and pending requests (today or cross-midnight yesterday within 20h)
  const { data: activeCheckIns } = await supabase.from('attendance_records').select('*')
    .eq('employee_id', finalEmployeeId)
    .eq('tenant_id', tenantId)
    .in('date', [today, yesterday])
    .is('time_out', null)
    .order('time_in', { ascending: false })
    .limit(1);
  const activeCheckIn = activeCheckIns?.[0] &&
    (activeCheckIns[0].date === today ||
      nowDate.getTime() - new Date(String(activeCheckIns[0].time_in)).getTime() <= 20 * 3600 * 1000)
    ? activeCheckIns[0]
    : null;

  const { data: rawPendings } = await supabase.from('attendance_requests').select('*')
    .eq('employee_id', finalEmployeeId)
    .eq('tenant_id', tenantId)
    .in('date', [today, yesterday])
    .is('time_out', null)
    .order('time_in', { ascending: false })
    .limit(1);
  const rawPending = rawPendings?.[0] &&
    (rawPendings[0].date === today ||
      nowDate.getTime() - new Date(String(rawPendings[0].time_in)).getTime() <= 20 * 3600 * 1000)
    ? rawPendings[0]
    : null;

  const mapRequestRecord = (req: any) => {
    if (!req) return req;
    return {
      ...req,
      ai_fraud_check: req.ai_fraud_check ?? req.metadata?.ai_fraud_check,
      requested_time_in: req.requested_time_in ?? req.metadata?.requested_time_in,
      reason_type: req.reason_type ?? req.metadata?.reason_type,
      gps_latitude: req.gps_latitude ?? req.metadata?.gps_latitude,
      gps_longitude: req.gps_longitude ?? req.metadata?.gps_longitude
    };
  };

  const pendingCheckIn = mapRequestRecord(rawPending);
  const currentCheckIn = activeCheckIn || pendingCheckIn;
  const isPendingTable = !!pendingCheckIn;

  if (currentCheckIn) {
    const roundedIn = applyRounding(new Date(String(currentCheckIn.time_in)), policy.rounding_minutes);
    const roundedOut = applyRounding(nowDate, policy.rounding_minutes);
    const duration = Math.max(0, Math.floor((roundedOut.getTime() - roundedIn.getTime()) / 60000));
    const productiveMinutes = Math.max(0, duration - policy.unpaid_break_duration_minutes);
    const productiveHours = Number((productiveMinutes / 60).toFixed(2));

    let nextStatus = String(currentCheckIn.status || 'present');
    if (!isPendingTable) {
      if (productiveHours < policy.min_hours_half_day) {
        nextStatus = 'absent';
      } else if (productiveHours < policy.min_hours_full_day) {
        nextStatus = 'half_day';
      }
    }

    let overtimeMinutes = 0;
    if (policy.overtime_eligibility) {
      const stdHoursInMinutes = policy.standard_hours * 60;
      if (productiveMinutes > stdHoursInMinutes) {
        const excess = productiveMinutes - stdHoursInMinutes;
        if (excess >= policy.overtime_min_minutes) {
          overtimeMinutes = Math.round(excess);
        }
      }
    }
    const computedOvertime = overtimeMinutes > 0 ? Number((overtimeMinutes / 60).toFixed(2)) : null;

    const tableToUpdate = isPendingTable ? 'attendance_requests' : 'attendance_records';
    const updatePayload: Record<string, any> = {
      time_out: now,
      duration,
      overtime_hours: computedOvertime,
    };
    if (!isPendingTable) {
      updatePayload.productive_hours = productiveHours;
      updatePayload.overtime_minutes = overtimeMinutes;
      updatePayload.status = nextStatus;
    }

    const { data: updated, error } = await supabase.from(tableToUpdate).update(updatePayload)
    .eq('id', currentCheckIn.id)
    .eq('tenant_id', tenantId)
    .select('*')
    .single();
    if (error || !updated) throw error ?? new Error('Failed to toggle checkout');

    return apiSuccess({
      action: 'checkout',
      ...updated,
      employee: employeeView,
      status: isPendingTable ? 'pending_approval' : updated.status
    }, `Time Out recorded successfully. Duration: ${duration} minutes`);
  }

  if (payload.idempotencyKey) {
    // Check both tables
    const { data: existingRecords } = await supabase.from('attendance_records').select('*').eq('idempotency_key', payload.idempotencyKey).eq('tenant_id', tenantId).maybeSingle();
    const { data: existingRequests } = await supabase.from('attendance_requests').select('*').eq('id', payload.idempotencyKey).eq('tenant_id', tenantId).maybeSingle(); // Request ID is usually used if idempotency isn't on table, but let's just do records check for idempotency
    
    if (existingRecords) {
      return apiSuccess({ action: 'checkin', ...existingRecords, employee: employeeView }, 'Check-in already processed');
    }
  }

  if (isWeekend) {
    // INSERT AS PENDING REQUEST if it's the weekend
    // User requested Option 2: Tap now, justify later.
    // They will need to log into the web UI to provide notes. 
    
    const { data: createdReq, error: reqError } = await supabase.from('attendance_requests').insert({
      employee_id: finalEmployeeId,
      date: today,
      time_in: now,
      time_out: null,
      duration: null,
      status: 'pending',
      check_in_method: checkInMethod,
      reader_id: payload.readerId ?? null,
      location: payload.location ?? null,
      notes: null, // Left null intentionally so UI flags it later
      tenant_id: tenantId,
      created_at: now,
      metadata: payload.metadata ?? null,
    }).select('*').single();
    
    if (reqError || !createdReq) throw reqError ?? new Error('Failed to toggle pending checkin');

    // Notify the employee that they MUST add notes via the dashboard
    await supabase.from('notifications').insert({
      user_id: employee.user_id,
      title: 'Missing Weekend Notes',
      message: 'You tapped in on a weekend! Please login to the dashboard and provide your justification notes so HR can approve this attendance.',
      type: 'warning',
      link: '/dashboard/attendance',
      is_read: false,
      tenant_id: tenantId,
      created_at: now,
    });

    return apiSuccess({
      action: 'checkin',
      ...mapRequestRecord(createdReq),
      employee: employeeView,
      status: 'pending_approval'
    }, 'Time In recorded successfully (Pending Justification)', { status: 202 });
  }

  const shift = await getShiftForEmployee(supabase, tenantId, finalEmployeeId, today);
  if (shift.shift_type !== 'split') {
    const { data: existingToday } = await supabase
      .from('attendance_records')
      .select('id, time_out')
      .eq('employee_id', finalEmployeeId)
      .eq('date', today)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (existingToday) {
      throw new ConflictError(
        existingToday.time_out
          ? 'Attendance already completed for today'
          : 'Already checked in for today'
      );
    }
  }

  let checkInStatus = 'present';
  if (!policy.is_flexible) {
    const roundedIn = applyRounding(nowDate, policy.rounding_minutes);
    const shiftStart = parseShiftTime(shift.start_time, today);
    const lateThreshold = new Date(shiftStart.getTime() + policy.grace_period_late_minutes * 60000);
    if (roundedIn > lateThreshold) {
      checkInStatus = 'late';
    }
  }

  // STANDARD WEEKDAY INSERTION
  const { data: created, error } = await supabase.from('attendance_records').insert({
    employee_id: finalEmployeeId,
    date: today,
    time_in: now,
    time_out: null,
    location_latitude: payload.locationLatitude ?? null,
    location_longitude: payload.locationLongitude ?? null,
    duration: null,
    status: checkInStatus,
    check_in_method: checkInMethod,
    reader_id: payload.readerId ?? null,
    location: payload.location ?? null,
    tag_uid: payload.tagUid ?? null,
    idempotency_key: payload.idempotencyKey || crypto.randomUUID(),
    synced_at: null,
    metadata: payload.metadata ?? null,
    tenant_id: tenantId,
    created_at: now,
  }).select('*').single();
  if (error || !created) throw error ?? new Error('Failed to toggle checkin');

  return apiSuccess({
    action: 'checkin',
    ...created,
    employee: employeeView,
  }, 'Time In recorded successfully', { status: 201 });
}, { requireAuth: true, roles: ['Employee'] });
