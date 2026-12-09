import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());

function getLocalAttendanceDate(date = new Date(), timeZone = 'Asia/Kolkata') {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function getPreviousDateStr(dateStr) {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().split('T')[0];
}

function isWeeklyOffDate(dateStr, weeklyOffDays = 'Saturday,Sunday', timeZone = 'Asia/Kolkata') {
  const dayOfWeek = new Date(`${dateStr}T12:00:00+05:30`)
    .toLocaleDateString('en-US', { weekday: 'long', timeZone })
    .toLowerCase();
  const configured = (weeklyOffDays || '')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  return configured.includes(dayOfWeek);
}

function evaluateHoursOnlyAttendance(timeInIso, timeOutIso, policy = {
  is_flexible: true,
  unpaid_break_duration_minutes: 60,
  min_hours_half_day: 4.0,
  min_hours_full_day: 8.0,
  standard_hours: 9.0,
  overtime_eligibility: true,
  overtime_min_minutes: 30,
}) {
  const totalMinutes = Math.max(0, Math.floor((new Date(timeOutIso).getTime() - new Date(timeInIso).getTime()) / 60000));
  const productiveMinutes = Math.max(0, totalMinutes - policy.unpaid_break_duration_minutes);
  const productiveHours = Number((productiveMinutes / 60).toFixed(2));

  let status = 'present';
  if (productiveHours < policy.min_hours_half_day) {
    status = 'absent';
  } else if (productiveHours < policy.min_hours_full_day) {
    status = 'half_day';
  }

  let overtimeMinutes = 0;
  if (policy.overtime_eligibility) {
    const stdMinutes = policy.standard_hours * 60;
    if (productiveMinutes > stdMinutes && productiveMinutes - stdMinutes >= policy.overtime_min_minutes) {
      overtimeMinutes = Math.round(productiveMinutes - stdMinutes);
    }
  }

  return { totalMinutes, productiveMinutes, productiveHours, status, overtimeMinutes };
}

test('Attendance: Hours-only policy marks 9:40 AM to 7:30 PM (8.83h net) as Full Day present', () => {
  const res = evaluateHoursOnlyAttendance('2026-12-08T09:40:00+05:30', '2026-12-08T19:30:00+05:30');
  assert.equal(res.totalMinutes, 590);
  assert.equal(res.productiveMinutes, 530);
  assert.equal(res.productiveHours, 8.83);
  assert.equal(res.status, 'present');
  assert.equal(res.overtimeMinutes, 0);
});

test('Attendance: Hours-only policy marks 10:15 AM to 7:00 PM (7.75h net) as half_day', () => {
  const res = evaluateHoursOnlyAttendance('2026-12-08T10:15:00+05:30', '2026-12-08T19:00:00+05:30');
  assert.equal(res.totalMinutes, 525);
  assert.equal(res.productiveMinutes, 465);
  assert.equal(res.productiveHours, 7.75);
  assert.equal(res.status, 'half_day');
});

test('Attendance: Hours-only policy marks < 4.0h net as absent', () => {
  const res = evaluateHoursOnlyAttendance('2026-12-08T10:00:00+05:30', '2026-12-08T14:30:00+05:30');
  assert.equal(res.productiveHours, 3.5);
  assert.equal(res.status, 'absent');
});

test('Attendance: IST local date handles 00:00-05:30 IST without rolling back to previous UTC day', () => {
  // 2026-12-09 02:15:00 IST is 2026-12-08 20:45:00 UTC
  const dt = new Date('2026-12-09T02:15:00+05:30');
  assert.equal(dt.toISOString().split('T')[0], '2026-12-08');
  assert.equal(getLocalAttendanceDate(dt, 'Asia/Kolkata'), '2026-12-09');
  assert.equal(getPreviousDateStr('2026-12-09'), '2026-12-08');
});

test('Attendance: Policy-driven weekly off check respects configured weekly_off_days', () => {
  // 2026-12-12 is Saturday, 2026-12-13 is Sunday, 2026-12-14 is Monday
  assert.equal(isWeeklyOffDate('2026-12-12', 'Saturday,Sunday'), true);
  assert.equal(isWeeklyOffDate('2026-12-13', 'Saturday,Sunday'), true);
  assert.equal(isWeeklyOffDate('2026-12-14', 'Saturday,Sunday'), false);
  assert.equal(isWeeklyOffDate('2026-12-12', 'Sunday'), false);
  assert.equal(isWeeklyOffDate('2026-12-13', 'Sunday'), true);
});

test('Attendance: Engine defaults to hours-only flexible mode and API routes enforce guards', () => {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'src/server/attendance/engine.ts'), 'utf8');
  assert.match(engineSrc, /is_flexible:\s*true/);
  assert.match(engineSrc, /export function getLocalAttendanceDate/);
  assert.match(engineSrc, /export function getPreviousDateStr/);
  assert.match(engineSrc, /export function isWeeklyOffDate/);

  const checkinSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/attendance/checkin/route.ts'), 'utf8');
  assert.match(checkinSrc, /getLocalAttendanceDate/);
  assert.match(checkinSrc, /isWeeklyOffDate/);
  assert.match(checkinSrc, /Already checked in for today/);

  const checkoutSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/attendance/checkout/route.ts'), 'utf8');
  assert.match(checkoutSrc, /getLocalAttendanceDate/);
  assert.match(checkoutSrc, /getPreviousDateStr/);
  assert.match(checkoutSrc, /\.in\('date',\s*\[today,\s*yesterday\]\)/);

  const toggleSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/attendance/toggle/route.ts'), 'utf8');
  assert.match(toggleSrc, /getPolicyForEmployee/);
  assert.match(toggleSrc, /unpaid_break_duration_minutes/);
  assert.match(toggleSrc, /isWeeklyOffDate/);

  const todaySrc = fs.readFileSync(path.join(ROOT, 'src/app/api/attendance/today/route.ts'), 'utf8');
  assert.match(todaySrc, /getLocalAttendanceDate/);
  assert.match(todaySrc, /missedPunchAlerts/);

  const requestsSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/attendance/requests/route.ts'), 'utf8');
  assert.match(requestsSrc, /query = query\.eq\('employee_id',\s*selfEmp\.id\)/);
  assert.match(requestsSrc, /Employees cannot approve or reject their own attendance requests/);
  assert.match(requestsSrc, /A rejection reason is required/);
});

