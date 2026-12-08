import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { callGroqAiEngine } from '@/server/ai/groq-client';

export const POST = withApiHandler(async (request, context) => {
  const { query, employeeId } = await request.json();
  if (!query || !employeeId) {
    throw new BadRequestError('query and employeeId are required');
  }

  const tenantId = context.auth?.user.tenantId;
  const accessToken = context.auth?.accessToken;
  if (!tenantId || !accessToken) throw new BadRequestError('Authorization and tenant info required');

  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(accessToken);

  // Fetch contextual employee details (avoid non-existent column selection like work_shift)
  let employee: any = null;
  const numericEmpId = Number(employeeId);
  if (Number.isInteger(numericEmpId) && numericEmpId > 0) {
    const { data: empById } = await supabase
      .from('employees')
      .select('*')
      .eq('id', numericEmpId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    employee = empById;
  }

  if (!employee && actor?.authUserId) {
    const { data: empByUser } = await supabase
      .from('employees')
      .select('*')
      .eq('user_id', actor.authUserId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    employee = empByUser;
  }

  const resolvedEmployeeId = employee?.id ?? (Number.isInteger(numericEmpId) && numericEmpId > 0 ? numericEmpId : null);

  const today = new Date().toISOString().split('T')[0];
  const startOfMonth = `${today.substring(0, 7)}-01`;
  const thirtyDaysAgoDate = new Date();
  thirtyDaysAgoDate.setDate(thirtyDaysAgoDate.getDate() - 30);
  const thirtyDaysAgo = thirtyDaysAgoDate.toISOString().split('T')[0];

  // Fetch attendance from both attendance_records and legacy attendance table
  const [recordsRes, legacyRes, exceptionsRes, policyRes] = await Promise.all([
    resolvedEmployeeId
      ? supabase
          .from('attendance_records')
          .select('date, status, time_in, time_out, duration')
          .eq('employee_id', resolvedEmployeeId)
          .eq('tenant_id', tenantId)
          .order('date', { ascending: false })
          .limit(500)
      : Promise.resolve({ data: [] }),
    resolvedEmployeeId
      ? supabase
          .from('attendance')
          .select('date, status, time_in, time_out, duration')
          .eq('employee_id', resolvedEmployeeId)
          .eq('tenant_id', tenantId)
          .order('date', { ascending: false })
          .limit(500)
      : Promise.resolve({ data: [] }),
    resolvedEmployeeId
      ? supabase
          .from('attendance_exceptions')
          .select('*')
          .eq('employee_id', resolvedEmployeeId)
          .gte('date', thirtyDaysAgo)
      : Promise.resolve({ data: [] }),
    supabase
      .from('attendance_policies')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_default', true)
      .maybeSingle(),
  ]);

  const allRows = [...(recordsRes.data || []), ...(legacyRes.data || [])];
  const exceptions = exceptionsRes.data || [];
  const policy = policyRes.data;

  const normalizeDate = (d: any) => (typeof d === 'string' ? d.slice(0, 10) : '');
  const isPresentStatus = (s: any, hasTimeIn: boolean) => {
    const st = String(s || '').toLowerCase();
    if (st === 'absent' || st === 'rejected' || st === 'cancelled') return false;
    if (['present', 'late', 'wfh', 'half_day', 'checked_in', 'checked_out', 'completed'].includes(st)) return true;
    return hasTimeIn;
  };

  const summarizeRows = (rows: any[]) => {
    const presentDates = new Set<string>();
    const onTimeDates = new Set<string>();
    const lateDates = new Set<string>();
    const absentDates = new Set<string>();

    for (const r of rows) {
      const dt = normalizeDate(r.date);
      if (!dt) continue;
      const st = String(r.status || '').toLowerCase();
      if (isPresentStatus(st, Boolean(r.time_in))) {
        presentDates.add(dt);
        if (st === 'late') lateDates.add(dt);
        else onTimeDates.add(dt);
      } else if (st === 'absent') {
        absentDates.add(dt);
      }
    }
    return {
      presentDays: presentDates.size,
      onTimeDays: onTimeDates.size,
      lateDays: lateDates.size,
      absentDays: absentDates.size,
    };
  };

  const overallStats = summarizeRows(allRows);
  const monthRows = allRows.filter((r: any) => {
    const dt = normalizeDate(r.date);
    return dt >= startOfMonth && dt <= today;
  });
  const monthStats = summarizeRows(monthRows);
  const last30Rows = allRows.filter((r: any) => normalizeDate(r.date) >= thirtyDaysAgo);
  const last30Stats = summarizeRows(last30Rows);

  const exceptionsList =
    exceptions.map((e: any) => `- Date: ${e.date}, Type: ${e.exception_type}, Resolved: ${e.resolved}`).join('\n') || 'None';

  const constructedPrompt = `You are the AI Attendance Assistant. Answer this question accurately using ONLY the Context Ledger below.
Question: "${query}"
Context Ledger:
- Employee ID: ${resolvedEmployeeId ?? employeeId}
- Current Date: ${today}
- Overall Recorded Attendance (All History): Present Days=${overallStats.presentDays} (On-Time=${overallStats.onTimeDays}, Late=${overallStats.lateDays}), Absent=${overallStats.absentDays}
- Last 30 Days (${thirtyDaysAgo} to ${today}): Present Days=${last30Stats.presentDays} (On-Time=${last30Stats.onTimeDays}, Late=${last30Stats.lateDays}), Absent=${last30Stats.absentDays}
- Current Calendar Month (${startOfMonth} to ${today}): Present Days=${monthStats.presentDays} (On-Time=${monthStats.onTimeDays}, Late=${monthStats.lateDays}), Absent=${monthStats.absentDays}
- Policy: Standard Hours=${policy?.standard_hours ?? 9.0} hrs, Grace Period=${policy?.grace_period_late_minutes ?? 15} mins, Rounding=${policy?.rounding_minutes ?? 0} mins, Overtime Eligible=${policy?.overtime_eligibility ? 'Yes' : 'No'}
- Recent Exceptions (Last 30 Days):
${exceptionsList}`;

  try {
    const aiResponse = await callGroqAiEngine({
      prompt: constructedPrompt,
      temperature: 0.1,
      useCache: false,
    });

    return NextResponse.json({
      success: true,
      answer: aiResponse.answer || 'Sorry, I could not generate a response at this time.',
      timestamp: new Date().toISOString()
    });
  } catch (err: any) {
    return NextResponse.json({
      success: false,
      message: 'AI assistant engine error',
      error: err.message
    }, { status: 500 });
  }
}, { requireAuth: true });
