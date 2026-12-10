import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError } from '@/server/http/errors';
import { getAdminRouteSupabase } from '@/server/supabase/route-helpers';
import { getLocalAttendanceDate, isWeeklyOffDate } from '@/server/attendance/engine';

export const POST = withApiHandler(async (_request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;

  if (!tenantId) {
    throw new BadRequestError('Tenant ID missing');
  }

  const supabase = getAdminRouteSupabase();

  const { data: employees, error: empErr } = await supabase
    .from('employees')
    .select('id, user_id')
    .eq('tenant_id', tenantId)
    .eq('status', 'active');

  if (empErr) throw new BadRequestError(empErr.message);
  if (!employees || employees.length === 0) {
    throw new BadRequestError('No active employees found to generate a roster');
  }

  const { data: shifts, error: shiftErr } = await supabase
    .from('shift_definitions')
    .select('id')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });

  if (shiftErr) throw new BadRequestError(shiftErr.message);
  if (!shifts || shifts.length === 0) {
    throw new BadRequestError('Create at least one shift definition before auto-generating a roster');
  }

  const todayStr = getLocalAttendanceDate();
  const baseDate = new Date(`${todayStr}T12:00:00Z`);
  const rowsToInsert: any[] = [];
  const dates: string[] = [];

  for (let i = 0; i < 7; i++) {
    const curr = new Date(baseDate);
    curr.setUTCDate(baseDate.getUTCDate() + i);
    const dateStr = curr.toISOString().split('T')[0];
    dates.push(dateStr);
    const isWeekend = isWeeklyOffDate(dateStr, 'Saturday,Sunday');

    employees.forEach((emp: any, index: number) => {
      if (!emp.user_id) return;
      const shiftId = shifts[index % shifts.length].id;
      rowsToInsert.push({
        tenant_id: tenantId,
        user_id: emp.user_id,
        employee_table_id: Number(emp.id),
        shift_id: isWeekend ? null : shiftId,
        roster_date: dateStr,
        is_weekly_off: isWeekend,
        status: 'Auto_Assigned',
      });
    });
  }

  const userIds = Array.from(new Set(rowsToInsert.map((r) => r.user_id)));
  if (userIds.length > 0 && dates.length > 0) {
    await supabase
      .from('shift_roster_assignments')
      .delete()
      .eq('tenant_id', tenantId)
      .in('user_id', userIds)
      .gte('roster_date', dates[0])
      .lte('roster_date', dates[dates.length - 1]);
  }

  if (rowsToInsert.length > 0) {
    const { error: insertErr } = await supabase
      .from('shift_roster_assignments')
      .insert(rowsToInsert);
    if (insertErr) throw new BadRequestError(insertErr.message);
  }

  return NextResponse.json({
    success: true,
    generatedRosterSlots: rowsToInsert.length,
    message: `AI Shift Roster auto-generated for ${employees.length} employee(s) (${rowsToInsert.length} slots)!`,
    timestamp: new Date().toISOString(),
  });
}, { requireAuth: true, roles: ['Admin', 'SuperAdmin', 'Manager'] });
