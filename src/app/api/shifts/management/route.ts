import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase } from '@/server/supabase/route-helpers';
import { listSupabaseProfilesByAuthIds } from '@/server/supabase/users';
import { getLocalAttendanceDate, isWeeklyOffDate } from '@/server/attendance/engine';
import { normalizeAppRole } from '@/server/auth/rbac';

// GET handler: Relational queries for shift definitions, roster assignments, swap requests, AI forecast & metrics
export const GET = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;

  if (!tenantId) throw new BadRequestError('Tenant ID missing');

  const supabase = getAdminRouteSupabase();

  // 1. Relational Query: Employees (use select('*') so optional columns like branch never fail)
  let employees: any[] = [];
  const { data: empData, error: empErr } = await supabase
    .from('employees')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('status', 'active');
  if (!empErr && empData) {
    employees = empData;
  }

  let usersList: any[] = [];
  const { data: usrData } = await supabase
    .from('users')
    .select('id, legacy_user_id, first_name, last_name, email')
    .eq('tenant_id', tenantId);
  if (usrData) usersList = usrData;

  const userMap = new Map(usersList.map((u: any) => [String(u.id), u]));

  const authIds = Array.from(new Set(employees.map((e: any) => String(e.user_id)).filter(Boolean)));
  const profilesMap =
    authIds.length > 0
      ? await listSupabaseProfilesByAuthIds(authIds, {
          accessToken: context.auth?.accessToken,
          tenantId,
          useAdmin: true,
        }).catch(() => new Map())
      : new Map();

  const employeeRoster = employees.map((e: any) => {
    const u = userMap.get(String(e.user_id)) || profilesMap.get(String(e.user_id)) || {};
    return {
      id: e.user_id || e.id,
      employeeTableId: e.id,
      name: `${u.first_name || 'Employee'} ${u.last_name || ''}`.trim(),
      email: u.email || '',
      department: e.department || 'Engineering',
      designation: e.designation || 'Software Engineer'
    };
  });

  // 2. Query Shift Definitions from DB `shift_definitions`
  let dbShifts: any[] = [];
  try {
    const { data } = await supabase
      .from('shift_definitions')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('name', { ascending: true });
    if (data && data.length > 0) {
      dbShifts = data;
    } else {
      // Auto-seed default shift definitions into DB if tenant has none yet
      const defaults = [
        {
          tenant_id: tenantId,
          shift_code: 'SFT-GEN',
          name: 'General Shift',
          shift_type: 'general',
          start_time: '09:00:00',
          end_time: '18:00:00',
          break_duration_minutes: 60,
          differential_pay_percentage: 0
        },
        {
          tenant_id: tenantId,
          shift_code: 'SFT-MRN',
          name: 'Morning Shift',
          shift_type: 'morning',
          start_time: '06:00:00',
          end_time: '15:00:00',
          break_duration_minutes: 60,
          differential_pay_percentage: 0
        },
        {
          tenant_id: tenantId,
          shift_code: 'SFT-NGT',
          name: 'Night Shift',
          shift_type: 'night',
          start_time: '22:00:00',
          end_time: '06:00:00',
          break_duration_minutes: 60,
          differential_pay_percentage: 10
        }
      ];
      const { data: seeded } = await supabase.from('shift_definitions').insert(defaults).select();
      if (seeded) dbShifts = seeded;
    }
  } catch (err) {
    console.warn('Shift definitions DB query info:', err);
  }

  // Determine whether caller can view all employees' rosters/swaps or only their own
  const normRole = normalizeAppRole(user.role);
  const rawRole = String((user as any).rawRole || user.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  const canViewAllRoster =
    normRole === 'SuperAdmin' ||
    normRole === 'Admin' ||
    normRole === 'Manager' ||
    ['superadmin', 'super_admin', 'admin', 'hr_manager', 'manager', 'project_manager', 'ceo', 'cto', 'business_owner'].includes(rawRole);

  // Resolve current user's auth UUID & employee table ID for self-scoping
  const matchedUserRow = usersList.find(
    (u: any) =>
      String(u.id) === String(user.id) ||
      (u.legacy_user_id != null && String(u.legacy_user_id) === String(user.id)) ||
      (user.email && u.email && String(u.email).toLowerCase() === String(user.email).toLowerCase())
  );
  const currentAuthId = String((user as any).providerUserId || matchedUserRow?.id || user.id || '');
  const currentEmployee = employees.find(
    (e: any) =>
      (currentAuthId && String(e.user_id) === currentAuthId) ||
      (user.id && String(e.user_id) === String(user.id)) ||
      (user.email && e.email && String(e.email).toLowerCase() === String(user.email).toLowerCase())
  );
  const selfUserIds = new Set(
    [currentAuthId, user.id ? String(user.id) : '', currentEmployee?.user_id ? String(currentEmployee.user_id) : ''].filter(Boolean)
  );
  const selfEmployeeTableId = currentEmployee?.id != null ? String(currentEmployee.id) : '';

  // 3. Query Roster Assignments from DB `shift_roster_assignments` joined with `shift_definitions`
  let dbRoster: any[] = [];
  try {
    const { data } = await supabase
      .from('shift_roster_assignments')
      .select('*, shift_definitions(*)')
      .eq('tenant_id', tenantId)
      .order('roster_date', { ascending: false });
    if (data) {
      dbRoster = canViewAllRoster
        ? data
        : data.filter(
            (r: any) =>
              (r.user_id && selfUserIds.has(String(r.user_id))) ||
              (selfEmployeeTableId && r.employee_table_id != null && String(r.employee_table_id) === selfEmployeeTableId)
          );
    }
  } catch (err) {
    console.warn('Roster assignments DB query info:', err);
  }

  // 4. Query Shift Swap Requests from DB `shift_swap_requests`
  let dbSwaps: any[] = [];
  try {
    const { data } = await supabase
      .from('shift_swap_requests')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });
    if (data) {
      dbSwaps = canViewAllRoster
        ? data
        : data.filter(
            (s: any) =>
              (s.requester_user_id && selfUserIds.has(String(s.requester_user_id))) ||
              (s.target_user_id && selfUserIds.has(String(s.target_user_id)))
          );
    }
  } catch (err) {
    console.warn('Shift swaps DB query info:', err);
  }

  const shiftSwaps = dbSwaps.map((s: any) => {
    const reqUser = userMap.get(String(s.requester_user_id)) || profilesMap.get(String(s.requester_user_id));
    const tgtUser = userMap.get(String(s.target_user_id)) || profilesMap.get(String(s.target_user_id));
    return {
      id: s.id,
      requesterName: reqUser ? `${reqUser.first_name || ''} ${reqUser.last_name || ''}`.trim() : 'Employee',
      targetName: tgtUser ? `${tgtUser.first_name || ''} ${tgtUser.last_name || ''}`.trim() : 'Employee',
      requesterDate: s.requester_roster_date,
      targetDate: s.target_roster_date,
      reason: s.reason || 'Personal request',
      status: s.status
    };
  });

  // Compute dynamic metrics from DB records (no hardcoded placeholders)
  const todayStr = getLocalAttendanceDate();
  const todayDt = new Date(`${todayStr}T12:00:00Z`);
  const dayOfWeek = todayDt.getUTCDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const mondayDt = new Date(todayDt);
  mondayDt.setUTCDate(todayDt.getUTCDate() + mondayOffset);
  const currentWeekDates = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(mondayDt);
    d.setUTCDate(mondayDt.getUTCDate() + i);
    return d.toISOString().split('T')[0];
  });
  const currentWeekSet = new Set(currentWeekDates);
  const currentWeekWorkingSlots = employeeRoster.length * 5;
  const scheduledWorkingSlots = dbRoster.filter(
    (a: any) => currentWeekSet.has(String(a.roster_date)) && !a.is_weekly_off && a.shift_id
  ).length;
  const coveragePct =
    currentWeekWorkingSlots > 0
      ? Math.min(100, Math.round((scheduledWorkingSlots / currentWeekWorkingSlots) * 1000) / 10)
      : 0;

  const shiftById = new Map(dbShifts.map((s: any) => [String(s.id), s]));
  let nightShiftDifferentialHours = 0;
  for (const a of dbRoster) {
    if (a.is_weekly_off || !a.shift_id) continue;
    const s = shiftById.get(String(a.shift_id));
    if (!s) continue;
    if (s.shift_type === 'night' || Number(s.differential_pay_percentage || 0) > 0) {
      const [sh, sm] = String(s.start_time || '00:00').split(':').map(Number);
      const [eh, em] = String(s.end_time || '00:00').split(':').map(Number);
      let mins = eh * 60 + em - (sh * 60 + sm);
      if (mins <= 0) mins += 24 * 60;
      mins = Math.max(0, mins - Number(s.break_duration_minutes || 0));
      nightShiftDifferentialHours += mins / 60;
    }
  }
  nightShiftDifferentialHours = Math.round(nightShiftDifferentialHours * 10) / 10;

  // Check consecutive-day 11h rest gap compliance
  let restGapViolations = 0;
  const assignmentsByUser = new Map<string, any[]>();
  for (const a of dbRoster) {
    if (a.is_weekly_off || !a.shift_id) continue;
    const uid = String(a.user_id);
    if (!assignmentsByUser.has(uid)) assignmentsByUser.set(uid, []);
    assignmentsByUser.get(uid)!.push(a);
  }
  for (const list of assignmentsByUser.values()) {
    list.sort((x, y) => String(x.roster_date).localeCompare(String(y.roster_date)));
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const curr = list[i];
      const prevDt = new Date(`${prev.roster_date}T12:00:00Z`).getTime();
      const currDt = new Date(`${curr.roster_date}T12:00:00Z`).getTime();
      if (Math.round((currDt - prevDt) / 86400000) !== 1) continue;
      const ps = shiftById.get(String(prev.shift_id));
      const cs = shiftById.get(String(curr.shift_id));
      if (!ps || !cs) continue;
      const [psh, psm] = String(ps.start_time).split(':').map(Number);
      const [peh, pem] = String(ps.end_time).split(':').map(Number);
      const [csh, csm] = String(cs.start_time).split(':').map(Number);
      const prevStartM = psh * 60 + psm;
      let prevEndM = peh * 60 + pem;
      if (prevEndM <= prevStartM) prevEndM += 24 * 60;
      const nextStartM = 24 * 60 + csh * 60 + csm;
      const restHours = (nextStartM - prevEndM) / 60;
      if (restHours < 11) restGapViolations += 1;
    }
  }

  const fatigueScore = Math.max(0, 100 - restGapViolations * 15);

  const utilizationMetrics = {
    rosterCoveragePercent: `${coveragePct}%`,
    nightShiftDifferentialHours,
    restGapViolations,
    fatigueScore,
    labourLawComplianceScore:
      restGapViolations === 0
        ? '100% Compliant (11h Rest Gaps Enforced)'
        : `${restGapViolations} Rest-Gap Warning(s) (<11h)`,
    pendingSwapsCount: shiftSwaps.filter(s => s.status === 'Pending').length
  };

  return NextResponse.json({
    success: true,
    employeeRoster,
    shiftDefinitions: dbShifts,
    rosterAssignments: dbRoster,
    shiftSwaps,
    utilizationMetrics
  });
}, { requireAuth: true });

// POST handler: Assigns Employee Shift Roster (single / bulk) OR creates Shift Definition
export const POST = withApiHandler(async (request, context) => {
  const payload = await request.json();
  const {
    isBulkAssignment = false,
    isRosterAssignment = false,
    // Shift Definition fields
    shiftCode,
    name,
    shiftType = 'general',
    startTime,
    endTime,
    breakDurationMinutes = 60,
    differentialPayPercentage = 0,
    // Roster Assignment fields
    userIds = [],
    employeeId,
    userId,
    shiftId,
    startDate,
    endDate,
    rosterDate,
    isWeeklyOff
  } = payload;

  const user = context.auth!.user;
  const tenantId = user.tenantId;

  if (!tenantId) throw new BadRequestError('Tenant ID missing');

  const supabase = getAdminRouteSupabase();

  // Detect whether this is a Shift Roster Assignment or Shift Definition Creation
  const isRoster = isBulkAssignment || isRosterAssignment || !!rosterDate || (Array.isArray(userIds) && userIds.length > 0) || !!employeeId || !!userId;

  if (isRoster) {
    let targetIds: any[] = [];
    if (Array.isArray(userIds) && userIds.length > 0) {
      targetIds = userIds;
    } else if (employeeId) {
      targetIds = [employeeId];
    } else if (userId) {
      targetIds = [userId];
    }

    if (targetIds.length === 0) {
      throw new BadRequestError('At least one employee must be selected for shift assignment');
    }

    const startDateStr = startDate || rosterDate;
    const endDateStr = endDate || rosterDate || startDate;

    if (!startDateStr) {
      throw new BadRequestError('Roster Date is required');
    }

    const isSingleDay = startDateStr === endDateStr;
    const explicitWeeklyOff = typeof isWeeklyOff === 'boolean' ? isWeeklyOff : false;
    const assignedShiftId = shiftId || null;

    if (!explicitWeeklyOff && !assignedShiftId && isSingleDay) {
      throw new BadRequestError('Please select a shift or mark as weekly off');
    }

    // Resolve employee records to match both user_id (UUID) and employee_table_id (bigint)
    const { data: dbEmployees } = await supabase
      .from('employees')
      .select('id, user_id, employee_id')
      .eq('tenant_id', tenantId);

    const { data: dbUsers } = await supabase
      .from('users')
      .select('id')
      .eq('tenant_id', tenantId);

    const resolvedTargets: { userId: string; employeeTableId: number | null }[] = [];

    for (const idVal of targetIds) {
      const idStr = String(idVal);
      const emp = dbEmployees?.find((e: any) => 
        String(e.id) === idStr || 
        String(e.user_id) === idStr || 
        String(e.employee_id) === idStr
      );

      if (emp && emp.user_id) {
        resolvedTargets.push({
          userId: emp.user_id,
          employeeTableId: Number(emp.id)
        });
      } else {
        const u = dbUsers?.find((usr: any) => String(usr.id) === idStr);
        if (u) {
          resolvedTargets.push({
            userId: u.id,
            employeeTableId: null
          });
        }
      }
    }

    if (resolvedTargets.length === 0) {
      throw new BadRequestError('Could not find active employee accounts for the selected staff');
    }

    const rowsToInsert: any[] = [];
    const curr = new Date(`${startDateStr}T12:00:00Z`);
    const end = new Date(`${endDateStr}T12:00:00Z`);

    while (curr <= end) {
      const dateStr = curr.toISOString().split('T')[0];
      const isWeekend = isWeeklyOffDate(dateStr, 'Saturday,Sunday');
      const off = typeof isWeeklyOff === 'boolean' ? isWeeklyOff : isWeekend;

      for (const target of resolvedTargets) {
        rowsToInsert.push({
          tenant_id: tenantId,
          user_id: target.userId,
          employee_table_id: target.employeeTableId,
          shift_id: off ? null : assignedShiftId,
          roster_date: dateStr,
          is_weekly_off: off,
          status: 'Assigned'
        });
      }
      curr.setUTCDate(curr.getUTCDate() + 1);
    }

    // Remove existing assignments for these employees in this date range to prevent duplicate slots
    const userIdsToClean = Array.from(new Set(rowsToInsert.map(r => r.user_id)));
    if (userIdsToClean.length > 0) {
      try {
        await supabase
          .from('shift_roster_assignments')
          .delete()
          .eq('tenant_id', tenantId)
          .in('user_id', userIdsToClean)
          .gte('roster_date', startDateStr)
          .lte('roster_date', endDateStr);
      } catch (cleanErr) {
        console.warn('Roster cleanup error:', cleanErr);
      }
    }

    const { error: insertError } = await supabase
      .from('shift_roster_assignments')
      .insert(rowsToInsert);

    if (insertError) {
      console.error('Roster insert error:', insertError);
      throw new BadRequestError(insertError.message || 'Failed to save shift assignment');
    }

    return NextResponse.json({
      success: true,
      assignedCount: rowsToInsert.length,
      message: rowsToInsert.length === 1
        ? (explicitWeeklyOff ? 'Weekly off scheduled successfully!' : 'Shift assigned successfully!')
        : `Shift Assignment completed for ${resolvedTargets.length} employee(s) (${rowsToInsert.length} roster slots)!`,
      timestamp: new Date().toISOString()
    });
  }

  // Otherwise, create Shift Definition
  if (!name || !name.trim()) {
    throw new BadRequestError('Shift Name is required');
  }
  if (!startTime || !endTime) {
    throw new BadRequestError('Shift Name, Start Time, and End Time are required');
  }

  let insertedShift: any = null;
  const { data, error: shiftError } = await supabase
    .from('shift_definitions')
    .insert({
      tenant_id: tenantId,
      shift_code: shiftCode || `SFT-${Math.floor(Math.random() * 9000 + 1000)}`,
      name: name.trim(),
      shift_type: shiftType,
      start_time: startTime,
      end_time: endTime,
      break_duration_minutes: Number(breakDurationMinutes) || 60,
      differential_pay_percentage: Number(differentialPayPercentage) || 0
    })
    .select()
    .single();

  if (shiftError) {
    console.error('Shift definition insert error:', shiftError);
    throw new BadRequestError(shiftError.message || 'Failed to create shift definition');
  }
  insertedShift = data;

  return NextResponse.json({
    success: true,
    shift: insertedShift,
    message: `Shift Definition "${name}" created successfully!`,
    timestamp: new Date().toISOString()
  }, { status: 201 });
}, { requireAuth: true, roles: ['Admin', 'SuperAdmin', 'Manager'] });

export const PUT = withApiHandler(async (request, context) => {
  const tenantId = context.auth?.user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant ID missing');

  const body = await request.json();
  const { id, name, shiftType, startTime, endTime, breakDurationMinutes, differentialPayPercentage } = body;
  if (!id) throw new BadRequestError('Shift ID is required');
  if (!name || !String(name).trim()) throw new BadRequestError('Shift Name is required');
  if (!startTime || !endTime) throw new BadRequestError('Start and End times are required');

  const supabase = getAdminRouteSupabase();
  const { data: updated, error } = await supabase
    .from('shift_definitions')
    .update({
      name: String(name).trim(),
      shift_type: shiftType || 'general',
      start_time: startTime,
      end_time: endTime,
      break_duration_minutes: Number(breakDurationMinutes ?? 60),
      differential_pay_percentage: Number(differentialPayPercentage ?? 0),
    })
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error || !updated) throw new NotFoundError('Shift definition not found or update failed');

  return NextResponse.json({
    success: true,
    shift: updated,
    message: `Shift Definition "${updated.name}" updated successfully!`,
  });
}, { requireAuth: true, roles: ['Admin', 'SuperAdmin', 'Manager'] });

export const DELETE = withApiHandler(async (request, context) => {
  const tenantId = context.auth?.user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant ID missing');

  const searchParams = new URL(request.url).searchParams;
  const shiftId = searchParams.get('id');
  const assignmentId = searchParams.get('assignmentId');
  const supabase = getAdminRouteSupabase();

  if (assignmentId) {
    const { error } = await supabase
      .from('shift_roster_assignments')
      .delete()
      .eq('id', assignmentId)
      .eq('tenant_id', tenantId);
    if (error) throw new BadRequestError(error.message);
    return NextResponse.json({ success: true, message: 'Roster assignment cleared' });
  }

  if (!shiftId) throw new BadRequestError('Shift ID or assignmentId query parameter is required');

  // Detach any roster assignments referencing this shift before deleting
  await supabase
    .from('shift_roster_assignments')
    .delete()
    .eq('shift_id', shiftId)
    .eq('tenant_id', tenantId);

  const { error } = await supabase
    .from('shift_definitions')
    .delete()
    .eq('id', shiftId)
    .eq('tenant_id', tenantId);

  if (error) throw new BadRequestError(error.message);

  return NextResponse.json({ success: true, message: 'Shift Definition deleted successfully!' });
}, { requireAuth: true, roles: ['Admin', 'SuperAdmin', 'Manager'] });
