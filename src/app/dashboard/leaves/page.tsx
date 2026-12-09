'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Loader2, Calendar, CalendarDays, Flag, Plus, Eye, ChevronLeft, ChevronRight, Check, X, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { LeaveRequestDialog } from '@/components/dashboard/LeaveRequestDialog';
import { hasPermission, hasFullAccess, UserRole } from '@/lib/permissions';

interface LeaveRequest {
  id: number;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
  createdAt: string;
  employeeId: number;
  leavePeriod?: string | null;
  actualDays?: number | null;
}

interface CompanyHoliday {
  id: number;
  date: string;
  reason: string;
  year: number;
}

interface AuthUser {
  id: string;
  role: string;
  firstName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
}

interface EmployeeData {
  id: number;
  userId?: number | null;
  employeeId?: string | null;
  department?: string | null;
  designation?: string | null;
  dateOfJoining?: string | null;
  status?: string | null;
  avatarUrl?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

const formatDisplayDate = (value: string | null | undefined) => {
  if (!value) return '-';
  const date = new Date(value);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatDateOrdinal = (value: string | null | undefined) => {
  if (!value) return '-';
  const date = new Date(value);
  const day = date.getDate();
  const suffix = day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th';
  const formatted = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${formatted.replace(String(day), `${day}${suffix}`)}`;
};

const getLeaveDaysCount = (leave: LeaveRequest) => {
  if (leave.actualDays !== undefined && leave.actualDays !== null && !isNaN(Number(leave.actualDays))) {
    return Number(leave.actualDays);
  }
  if (leave.startDate && leave.endDate) {
    const start = new Date(leave.startDate);
    const end = new Date(leave.endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return 1;
    let count = 0;
    const cur = new Date(start);
    while (cur <= end) {
      const day = cur.getDay();
      if (day !== 0 && day !== 6) { // exclude weekends
        count++;
      }
      cur.setDate(cur.getDate() + 1);
    }
    return count > 0 ? count : 1;
  }
  return 1;
};

const getLeaveDaysDisplay = (leave: LeaveRequest) => {
  const days = getLeaveDaysCount(leave);
  const formatted = Number.isInteger(days) ? String(days) : days.toFixed(2);
  return `${formatted} ${days === 1 ? 'Day' : 'Days'}`;
};

const getLeaveStatusBadge = (status: string) => {
  const normalized = status.toLowerCase();
  if (normalized === 'approved') return <Badge className="bg-emerald-100 text-emerald-700">Approved</Badge>;
  if (normalized === 'rejected') return <Badge className="bg-rose-100 text-rose-700">Rejected</Badge>;
  if (normalized === 'pending') return <Badge className="bg-sky-100 text-sky-700">Pending</Badge>;
  return <Badge className="bg-secondary text-secondary-foreground">{status}</Badge>;
};

const years = [new Date().getFullYear(), new Date().getFullYear() + 1, new Date().getFullYear() - 1];
const PAGE_SIZE = 20;

export default function LeavesPage() {
  const [activeTab, setActiveTab] = useState('leave');
  const [loading, setLoading] = useState(true);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [holidays, setHolidays] = useState<CompanyHoliday[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [holidayYear, setHolidayYear] = useState(new Date().getFullYear());
  const [showDialog, setShowDialog] = useState(false);
  const [viewingLeave, setViewingLeave] = useState<LeaveRequest | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [employeeData, setEmployeeData] = useState<EmployeeData | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Admin states
  const [allLeaveRequests, setAllLeaveRequests] = useState<LeaveRequest[]>([]);
  const [employees, setEmployees] = useState<EmployeeData[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [leavePage, setLeavePage] = useState(0);
  const [personalLeavePage, setPersonalLeavePage] = useState(0);
  const [holidayPage, setHolidayPage] = useState(0);
  const [leaveStartDate, setLeaveStartDate] = useState('');
  const [leaveEndDate, setLeaveEndDate] = useState('');
  const [adminLeaveStatusFilter, setAdminLeaveStatusFilter] = useState('all');
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState('all');
  const [approvingLeave, setApprovingLeave] = useState<LeaveRequest | null>(null);
  const [rejectingLeave, setRejectingLeave] = useState<LeaveRequest | null>(null);
  const [deletingLeave, setDeletingLeave] = useState<LeaveRequest | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Comp-Off states
  const [compOffRequests, setCompOffRequests] = useState<any[]>([]);
  const [compOffBalance, setCompOffBalance] = useState(0);
  const [compOffExpiringSoon, setCompOffExpiringSoon] = useState(0);
  const [eligibleWorkedDates, setEligibleWorkedDates] = useState<string[]>([]);
  const [compOffCanApprove, setCompOffCanApprove] = useState(false);
  const [compOffWorkedDate, setCompOffWorkedDate] = useState('');
  const [compOffDays, setCompOffDays] = useState('1');
  const [compOffReason, setCompOffReason] = useState('');
  const [submittingCompOff, setSubmittingCompOff] = useState(false);

  useEffect(() => {
    fetchCurrentUser();
  }, []);

  useEffect(() => {
    if (user) {
      fetchEmployeeData();
      if (isFullAccessUser) {
        fetchAllLeaveRequests();
      }
    }
  }, [user]);

  const fetchCompOff = async () => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('session_token') : null;
      const res = await fetch('/api/leaves/comp-off', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = await res.json();
        setCompOffRequests(Array.isArray(json.requests) ? json.requests : []);
        setCompOffBalance(Number(json.balance || 0));
        setCompOffExpiringSoon(Number(json.expiringSoon || 0));
        setEligibleWorkedDates(Array.isArray(json.eligibleWorkedDates) ? json.eligibleWorkedDates : []);
        setCompOffCanApprove(Boolean(json.canApprove));
      }
    } catch {
      // Non-blocking
    }
  };

  const handleSubmitCompOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compOffWorkedDate || !compOffReason.trim()) {
      toast.error('Please select the worked date and enter a reason');
      return;
    }
    setSubmittingCompOff(true);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('session_token') : null;
      const res = await fetch('/api/leaves/comp-off', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          workedDate: compOffWorkedDate,
          days: Number(compOffDays),
          reason: compOffReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit Comp-Off');
      toast.success('Comp-Off request submitted (valid for 90 days once approved)');
      setCompOffWorkedDate('');
      setCompOffReason('');
      await fetchCompOff();
    } catch (err: any) {
      toast.error(err.message || 'Could not submit Comp-Off');
    } finally {
      setSubmittingCompOff(false);
    }
  };

  const handleCompOffDecision = async (id: string, action: 'approve' | 'reject') => {
    let rejectionReason = '';
    if (action === 'reject') {
      const input = typeof window !== 'undefined' ? window.prompt('Enter rejection reason:') : '';
      if (!input || !input.trim()) {
        toast.error('Rejection reason is required');
        return;
      }
      rejectionReason = input.trim();
    }
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('session_token') : null;
      const res = await fetch('/api/leaves/comp-off', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ id, action, rejectionReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update Comp-Off');
      toast.success(`Comp-Off ${action === 'approve' ? 'approved' : 'rejected'}`);
      await fetchCompOff();
    } catch (err: any) {
      toast.error(err.message || 'Action failed');
    }
  };

  useEffect(() => {
    if (user) {
      fetchLeaveRequests();
      fetchCompanyHolidays();
      fetchCompOff();
    }
  }, [user, employeeData, statusFilter, holidayYear]);

  const isFullAccessUser = user && hasFullAccess(user.role as UserRole);
  const canApproveLeaves = user && hasPermission(user.role as UserRole, 'myAccount', 'canApprove');
  const canDeleteRecords = user && hasPermission(user.role as UserRole, 'myAccount', 'canDelete');

  const fetchCurrentUser = async () => {
    const token = localStorage.getItem('session_token');
    if (!token) return;

    const response = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      toast.error('Unable to load user profile');
      return;
    }

    const data = await response.json();
    const currentUser = data?.user ?? data?.data ?? null;
    setUser(currentUser);
    if (currentUser?.employeeRecordId) {
      setEmployeeData((prev) => prev ?? {
        id: currentUser.employeeRecordId,
        userId: currentUser.id,
        employeeId: currentUser.employeeId ?? null,
        department: currentUser.department ?? null,
        designation: currentUser.designation ?? null,
        dateOfJoining: currentUser.dateOfJoining ?? null,
        status: currentUser.status ?? null,
        firstName: currentUser.firstName ?? null,
        lastName: currentUser.lastName ?? null,
        avatarUrl: currentUser.avatarUrl ?? null,
      });
    }
  };

  const fetchEmployeeData = async () => {
    const token = localStorage.getItem('session_token');
    const u = user as any;
    if (!token || !u) return;

    const queryParam = u.employeeRecordId ? `id=${u.employeeRecordId}` : `userId=${u.id}&limit=1`;
    const response = await fetch(`/api/employees?${queryParam}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      // If employee fetch fails, do not wipe out seed from currentUser
      return;
    }

    const json = await response.json();
    const currentEmployee = Array.isArray(json)
      ? json[0]
      : (json?.data ? (Array.isArray(json.data) ? json.data[0] : json.data) : json);

    if (currentEmployee && currentEmployee.id) {
      setEmployeeData({
        id: currentEmployee.id,
        userId: currentEmployee.userId ?? u.id,
        employeeId: currentEmployee.employeeId ?? null,
        department: currentEmployee.department ?? u.department ?? null,
        designation: currentEmployee.designation ?? u.designation ?? null,
        dateOfJoining: currentEmployee.dateOfJoining ?? u.dateOfJoining ?? null,
        status: currentEmployee.status ?? null,
        firstName: u.firstName ?? null,
        lastName: u.lastName ?? null,
        avatarUrl: u.avatarUrl ?? null,
      });
    }

    // Fetch all employees and users for admin mapping
    if (u && hasFullAccess(u.role as UserRole)) {
      const empRes = await fetch('/api/employees?limit=1000', { headers: { Authorization: `Bearer ${token}` } });
      const usrRes = await fetch('/api/users?limit=1000', { headers: { Authorization: `Bearer ${token}` } });
      if (empRes.ok) {
        const empJson = await empRes.json();
        setEmployees(Array.isArray(empJson) ? empJson : empJson?.data ?? []);
      }
      if (usrRes.ok) {
        const usrJson = await usrRes.json();
        setUsers(Array.isArray(usrJson) ? usrJson : usrJson?.data ?? []);
      }
    }
  };

  const fetchAllLeaveRequests = async () => {
    try {
      const token = localStorage.getItem('session_token');
      const response = await fetch('/api/leave-requests?limit=1000', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const json = await response.json();
        setAllLeaveRequests(Array.isArray(json) ? json : json?.data ?? []);
      }
    } catch { }
  };

  const fetchLeaveRequests = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('session_token');
      if (!token) return;

      let url = '/api/leave-requests?limit=100';
      if (employeeData?.id) {
        url += `&employeeId=${employeeData.id}`;
      }
      if (statusFilter !== 'all') {
        url += `&status=${encodeURIComponent(statusFilter)}`;
      }

      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        toast.error('Failed to load leave requests');
        return;
      }

      const json = await response.json();
      const leaveList = Array.isArray(json) ? json : json?.data ?? [];
      setLeaveRequests(leaveList);
    } catch (error) {
      console.error(error);
      toast.error('Unable to fetch leave requests');
    } finally {
      setLoading(false);
    }
  };

  const fetchCompanyHolidays = async () => {
    try {
      const token = localStorage.getItem('session_token');
      if (!token) return;

      const response = await fetch(`/api/company-holidays?year=${holidayYear}&limit=100`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        toast.error('Failed to load company holidays');
        return;
      }

      const json = await response.json();
      const holidayList = Array.isArray(json) ? json : json?.data ?? [];
      setHolidays(holidayList);
    } catch (error) {
      console.error(error);
      toast.error('Unable to fetch company holidays');
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([fetchLeaveRequests(), fetchCompanyHolidays(), isFullAccessUser && fetchAllLeaveRequests()]);
      toast.success('Leave and holiday data refreshed');
    } catch {
      toast.error('Refresh failed');
    } finally {
      setRefreshing(false);
    }
  };

  const updateLeaveStatus = async (id: number, status: string, isApproval: boolean) => {
    setActionLoading(true);
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch(`/api/leave-requests/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status })
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || error.message || 'Update failed');
      }
      toast.success(`Leave request ${isApproval ? 'approved' : 'rejected'}`);
      await fetchAllLeaveRequests();
      setApprovingLeave(null);
      setRejectingLeave(null);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update leave request');
    } finally {
      setActionLoading(false);
    }
  };

  const handleLeaveDelete = async (id: number) => {
    setActionLoading(true);
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch(`/api/leave-requests/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || error.message || 'Deletion failed');
      }
      toast.success('Leave request deleted');
      await fetchAllLeaveRequests();
      setDeletingLeave(null);
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete leave request');
    } finally {
      setActionLoading(false);
    }
  };

  const getEmployeeName = (employeeId: number) => {
    const emp = employees.find(e => e.id === employeeId);
    if (!emp) return 'Unknown';
    const usr = users.find(u => Number(u.id) === emp.userId || u.id === String(emp.userId));
    return usr ? `${usr.firstName} ${usr.lastName}` : 'Unknown';
  };

  const leaveCount = useMemo(() => leaveRequests.length, [leaveRequests]);

  const filteredAllLeaveRequests = allLeaveRequests.filter((leave) => {
    if (selectedEmployeeFilter !== 'all' && leave.employeeId !== Number(selectedEmployeeFilter)) return false;
    if (adminLeaveStatusFilter !== 'all' && leave.status !== adminLeaveStatusFilter) return false;
    if (leaveStartDate && new Date(leave.startDate) < new Date(leaveStartDate)) return false;
    if (leaveEndDate && new Date(leave.endDate) > new Date(leaveEndDate)) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Premium Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-950 via-[#0f172a] to-slate-950 p-6 border border-zinc-800 shadow-xl">
        <div className="absolute right-0 top-0 -mr-6 -mt-6 h-32 w-32 rounded-full bg-[#f87941]/10 blur-2xl animate-pulse"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-[#f87941] via-orange-400 to-amber-500 bg-clip-text text-transparent flex items-center gap-2">
              <Calendar className="h-8 w-8 text-[#f87941]" />
              {isFullAccessUser ? 'Employee Leave Management' : 'My Leaves & Time Off'}
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              {isFullAccessUser
                ? 'Manage employee leave requests, policy settings, and holidays'
                : 'Apply for leaves, track approval status, and view holiday calendars.'}
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setShowDialog(true)} className="bg-[#f87941] hover:bg-[#e06634] text-white font-bold">
              <Plus className="mr-2 h-4 w-4" /> Apply Leave
            </Button>
          </div>
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardContent className="grid gap-4 lg:grid-cols-[1.75fr_1fr] p-6">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Employee</p>
            <p className="text-2xl font-semibold">{user ? `${user.firstName} ${user.lastName}` : 'Employee details'}</p>
            <p className="text-sm text-muted-foreground">
              {employeeData?.designation ? `${employeeData.designation} • ${employeeData.department ?? 'No department'}` : 'Employee record not available yet.'}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-3xl border border-border bg-muted/50 dark:bg-zinc-900/60 p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Employee ID</p>
              <p className="mt-2 text-base font-semibold text-foreground">{employeeData?.employeeId ?? 'N/A'}</p>
            </div>
            <div className="rounded-3xl border border-border bg-muted/50 dark:bg-zinc-900/60 p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Joined</p>
              <p className="mt-2 text-base font-semibold text-foreground">{formatDisplayDate(employeeData?.dateOfJoining)}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="rounded-full bg-muted/50 p-1">
          {isFullAccessUser && (
            <TabsTrigger value="all-leaves" className="rounded-full px-4 py-2">
              All Leaves
            </TabsTrigger>
          )}
          <TabsTrigger value="leave" className="rounded-full px-4 py-2">
            My Leaves
          </TabsTrigger>
          <TabsTrigger value="holidays" className="rounded-full px-4 py-2">
            Company Holidays
          </TabsTrigger>
          <TabsTrigger value="comp-off" className="rounded-full px-4 py-2">
            Comp-Off Credits ({compOffBalance})
          </TabsTrigger>
        </TabsList>

        {isFullAccessUser && (
          <TabsContent value="all-leaves">
            <Card>
              <CardHeader>
                <CardTitle>All Employee Leave Requests</CardTitle>
                <CardDescription>View, approve, reject, and manage all employee leave requests</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label>Employee</Label>
                    <Select value={selectedEmployeeFilter} onValueChange={setSelectedEmployeeFilter}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Employees</SelectItem>
                        {employees.map(emp => (
                          <SelectItem key={emp.id} value={emp.id.toString()}>
                            {getEmployeeName(emp.id)} ({emp.employeeId})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Leave Status</Label>
                    <Select value={adminLeaveStatusFilter} onValueChange={setAdminLeaveStatusFilter}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Status</SelectItem>
                        <SelectItem value="approved">Approved</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="rejected">Rejected</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>From Date</Label>
                    <Input type="date" value={leaveStartDate} onChange={(e) => setLeaveStartDate(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label>To Date</Label>
                    <Input type="date" value={leaveEndDate} onChange={(e) => setLeaveEndDate(e.target.value)} />
                  </div>
                </div>

                <div className="max-h-[600px] overflow-y-auto rounded-md border text-[13px]">
                  <Table>
                    <TableHeader className="sticky top-0 bg-background z-10 shadow-sm">
                      <TableRow>
                        <TableHead>Employee</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>From Date</TableHead>
                        <TableHead>To Date</TableHead>
                        <TableHead>Days</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loading ? (
                        <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></TableCell></TableRow>
                      ) : filteredAllLeaveRequests.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">No leave requests found</TableCell>
                        </TableRow>
                      ) : (
                        filteredAllLeaveRequests.slice(leavePage * PAGE_SIZE, (leavePage + 1) * PAGE_SIZE).map((leave) => (
                          <TableRow key={leave.id}>
                            <TableCell className="font-medium">{getEmployeeName(leave.employeeId)}</TableCell>
                            <TableCell className="capitalize">{leave.leaveType.replace(/_/g, ' ')}</TableCell>
                            <TableCell className="whitespace-nowrap">{formatDateOrdinal(leave.startDate)}</TableCell>
                            <TableCell className="whitespace-nowrap">{formatDateOrdinal(leave.endDate)}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge variant="outline" className="font-bold text-foreground bg-muted/50 border-border">
                                {getLeaveDaysDisplay(leave)}
                              </Badge>
                            </TableCell>
                            <TableCell>{getLeaveStatusBadge(leave.status)}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-2">
                                <Button variant="ghost" size="sm" onClick={() => setViewingLeave(leave)}><Eye className="h-4 w-4 text-blue-600" /></Button>
                                {canApproveLeaves && leave.status === 'pending' && (
                                  <>
                                    <Button variant="ghost" size="sm" onClick={() => setApprovingLeave(leave)}><Check className="h-4 w-4 text-green-600" /></Button>
                                    <Button variant="ghost" size="sm" onClick={() => setRejectingLeave(leave)}><X className="h-4 w-4 text-red-600" /></Button>
                                  </>
                                )}
                                {canDeleteRecords && (
                                  <Button variant="ghost" size="sm" onClick={() => setDeletingLeave(leave)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex items-center justify-between space-x-2 py-4 border-t">
                  <div className="text-sm text-muted-foreground">Page {leavePage + 1}</div>
                  <div className="space-x-2">
                    <Button variant="outline" size="sm" onClick={() => setLeavePage(prev => Math.max(0, prev - 1))} disabled={leavePage === 0 || loading}>
                      Previous
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setLeavePage(prev => prev + 1)} disabled={filteredAllLeaveRequests.length <= (leavePage + 1) * PAGE_SIZE || loading}>
                      Next
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="leave" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>My Leave History</CardTitle>
                  <CardDescription>View and manage your leave requests.</CardDescription>
                </div>

              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 lg:grid-cols-4">
                <div className="space-y-2">
                  <Label>Start Date</Label>
                  <Input type="date" placeholder="dd/mm/yyyy" disabled />
                </div>
                <div className="space-y-2">
                  <Label>End Date</Label>
                  <Input type="date" placeholder="dd/mm/yyyy" disabled />
                </div>
                <div className="space-y-2">
                  <Label>Leave Status</Label>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger>
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end">
                  <Button variant="outline" className="w-full" onClick={() => setStatusFilter('all')}>
                    Clear
                  </Button>
                </div>
              </div>

              <div className="max-h-[600px] overflow-y-auto rounded-xl border">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>From Date</TableHead>
                      <TableHead>To Date</TableHead>
                      <TableHead>Days</TableHead>
                      <TableHead>Applied On</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                          <Loader2 className="mx-auto h-6 w-6 animate-spin" />
                        </TableCell>
                      </TableRow>
                    ) : leaveRequests.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                          No leave requests found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      leaveRequests.slice(personalLeavePage * PAGE_SIZE, (personalLeavePage + 1) * PAGE_SIZE).map((leave) => (
                        <TableRow key={leave.id}>
                          <TableCell className="font-medium capitalize">{leave.leaveType.replace(/_/g, ' ')}</TableCell>
                          <TableCell className="whitespace-nowrap">{formatDateOrdinal(leave.startDate)}</TableCell>
                          <TableCell className="whitespace-nowrap">{formatDateOrdinal(leave.endDate)}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant="outline" className="font-bold text-slate-800 bg-slate-50 border-slate-200">
                              {getLeaveDaysDisplay(leave)}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{formatDateOrdinal(leave.createdAt)}</TableCell>
                          <TableCell>{getLeaveStatusBadge(leave.status)}</TableCell>
                          <TableCell className="text-right">
                            <Button variant="ghost" size="sm" onClick={() => setViewingLeave(leave)}>
                              <Eye className="h-4 w-4 text-blue-600" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="flex items-center justify-between pt-4 border-t">
                <div className="text-sm text-muted-foreground">
                  Page {personalLeavePage + 1}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPersonalLeavePage(p => Math.max(0, p - 1))}
                    disabled={personalLeavePage === 0 || loading}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPersonalLeavePage(p => p + 1)}
                    disabled={leaveRequests.length <= (personalLeavePage + 1) * PAGE_SIZE || loading}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="holidays">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Company Holidays</CardTitle>
                  <CardDescription>View company holidays and plan your time off.</CardDescription>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 sm:w-auto w-full">
                  <Select value={String(holidayYear)} onValueChange={(value) => setHolidayYear(Number(value))}>
                    <SelectTrigger>
                      <SelectValue placeholder="Year" />
                    </SelectTrigger>
                    <SelectContent>
                      {years.map((yearOption) => (
                        <SelectItem key={yearOption} value={String(yearOption)}>
                          {yearOption}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {holidays.length === 0 ? (
                <p className="text-sm text-muted-foreground">No holidays found for the selected year.</p>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2">
                    {holidays.slice(holidayPage * PAGE_SIZE, (holidayPage + 1) * PAGE_SIZE).map((holiday) => (
                      <div key={holiday.id} className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-semibold">{holiday.reason}</p>
                            <p className="text-xs text-muted-foreground">{formatDisplayDate(holiday.date)}</p>
                          </div>
                          <Badge className="bg-primary/10 text-primary">{holiday.year}</Badge>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t">
                    <div className="text-sm text-muted-foreground">
                      Page {holidayPage + 1}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setHolidayPage(p => Math.max(0, p - 1))}
                        disabled={holidayPage === 0 || loading}
                      >
                        Previous
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setHolidayPage(p => p + 1)}
                        disabled={holidays.length <= (holidayPage + 1) * PAGE_SIZE || loading}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="comp-off" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-5">
                <div className="text-xs text-muted-foreground font-semibold">Available Comp-Off Balance</div>
                <div className="text-3xl font-black mt-1">{compOffBalance} Days</div>
                <div className="text-xs text-muted-foreground mt-1">Valid for 90 days from worked date</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <div className="text-xs text-muted-foreground font-semibold">Expiring Within 30 Days</div>
                <div className="text-3xl font-black text-amber-600 mt-1">{compOffExpiringSoon} Days</div>
                <div className="text-xs text-muted-foreground mt-1">Use before expiry date</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <div className="text-xs text-muted-foreground font-semibold">Eligible Weekend / Holiday Days</div>
                <div className="text-3xl font-black text-emerald-600 mt-1">{eligibleWorkedDates.length}</div>
                <div className="text-xs text-muted-foreground mt-1">Unclaimed worked non-working days</div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">Request Comp-Off Credit</CardTitle>
                <CardDescription>
                  Claim compensatory off for working on a weekly off or company holiday.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmitCompOff} className="space-y-4">
                  {eligibleWorkedDates.length > 0 && (
                    <div className="space-y-1.5">
                      <Label className="text-xs">Quick-Select Eligible Worked Date</Label>
                      <div className="flex flex-wrap gap-1.5">
                        {eligibleWorkedDates.slice(0, 6).map((d) => (
                          <Button
                            key={d}
                            type="button"
                            size="sm"
                            variant={compOffWorkedDate === d ? 'default' : 'outline'}
                            onClick={() => setCompOffWorkedDate(d)}
                            className="h-7 text-xs"
                          >
                            {d}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Worked Date *</Label>
                      <Input
                        type="date"
                        value={compOffWorkedDate}
                        onChange={(e) => setCompOffWorkedDate(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Credit Days *</Label>
                      <Select value={compOffDays} onValueChange={setCompOffDays}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1">1.0 Full Day</SelectItem>
                          <SelectItem value="0.5">0.5 Half Day</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Work / Project Justification *</Label>
                    <Input
                      placeholder="e.g. Weekend production deployment / Urgent client release"
                      value={compOffReason}
                      onChange={(e) => setCompOffReason(e.target.value)}
                      required
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={submittingCompOff}
                    className="w-full bg-[#f87941] hover:bg-[#e06634] text-white font-bold"
                  >
                    {submittingCompOff ? 'Submitting...' : 'Submit Comp-Off Request'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base">Comp-Off Ledger & Approvals</CardTitle>
                <CardDescription>Tracks worked dates, 90-day expiry, and approval status</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-md border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {compOffCanApprove && <TableHead>Employee</TableHead>}
                        <TableHead>Worked Date</TableHead>
                        <TableHead>Days</TableHead>
                        <TableHead>Expires On</TableHead>
                        <TableHead>Status</TableHead>
                        {compOffCanApprove && <TableHead className="text-right">Actions</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {compOffRequests.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={compOffCanApprove ? 6 : 4} className="text-center py-6 text-muted-foreground">
                            No Comp-Off requests found.
                          </TableCell>
                        </TableRow>
                      ) : (
                        compOffRequests.map((item) => (
                          <TableRow key={item.id}>
                            {compOffCanApprove && <TableCell className="font-medium">{item.employeeName}</TableCell>}
                            <TableCell>{formatDateOrdinal(item.worked_date)}</TableCell>
                            <TableCell>{item.days}d</TableCell>
                            <TableCell>{formatDateOrdinal(item.expires_at)}</TableCell>
                            <TableCell>{getLeaveStatusBadge(item.effectiveStatus || item.status)}</TableCell>
                            {compOffCanApprove && (
                              <TableCell className="text-right">
                                {item.status === 'pending' && (
                                  <div className="flex justify-end gap-1">
                                    <Button variant="ghost" size="sm" onClick={() => handleCompOffDecision(item.id, 'approve')}>
                                      <Check className="h-4 w-4 text-green-600" />
                                    </Button>
                                    <Button variant="ghost" size="sm" onClick={() => handleCompOffDecision(item.id, 'reject')}>
                                      <X className="h-4 w-4 text-red-600" />
                                    </Button>
                                  </div>
                                )}
                              </TableCell>
                            )}
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <LeaveRequestDialog
        open={showDialog}
        onOpenChange={setShowDialog}
        employeeData={
          employeeData ?? ((user as any)?.employeeRecordId ? {
            id: (user as any).employeeRecordId,
            userId: user!.id,
            employeeId: (user as any).employeeId ?? null,
            department: (user as any).department ?? null,
            designation: (user as any).designation ?? null,
            dateOfJoining: (user as any).dateOfJoining ?? null,
            status: (user as any).status ?? null,
            firstName: user!.firstName ?? null,
            lastName: user!.lastName ?? null,
            avatarUrl: user!.avatarUrl ?? null,
          } : { id: 0 })
        }
        userRole={user?.role ?? 'Employee'}
        onSuccess={() => {
          fetchLeaveRequests();
          if (isFullAccessUser) fetchAllLeaveRequests();
          setShowDialog(false);
        }}
      />

      <Dialog open={viewingLeave !== null} onOpenChange={() => setViewingLeave(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="pb-4 border-b">
            <DialogTitle className="flex items-center gap-2 text-xl">
              <Calendar className="h-5 w-5 text-primary" />
              Leave Application
            </DialogTitle>
            <DialogDescription>Full details of the submitted leave request</DialogDescription>
          </DialogHeader>

          {viewingLeave && (
            <div className="space-y-6 py-6">
              <div className="grid grid-cols-2 gap-x-8 gap-y-4">
                {isFullAccessUser && (
                  <div className="space-y-1 col-span-2 sm:col-span-1">
                    <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Employee</span>
                    <p className="font-semibold text-sm">{getEmployeeName(viewingLeave.employeeId)}</p>
                  </div>
                )}
                <div className="space-y-1">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Leave Type</span>
                  <p className="font-semibold text-sm capitalize">{viewingLeave.leaveType.replace(/_/g, ' ')}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Status</span>
                  <div>{getLeaveStatusBadge(viewingLeave.status)}</div>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Total Leave Days</span>
                  <p className="font-bold text-sm text-primary">
                    {getLeaveDaysDisplay(viewingLeave)}
                    {viewingLeave.leavePeriod && viewingLeave.leavePeriod !== 'full_day' && (
                      <span className="text-xs font-normal text-muted-foreground ml-1 capitalize">
                        ({viewingLeave.leavePeriod.replace(/_/g, ' ')})
                      </span>
                    )}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Applied On</span>
                  <p className="font-medium text-xs text-muted-foreground">{formatDateOrdinal(viewingLeave.createdAt)}</p>
                </div>
              </div>

              <div className="bg-primary/5 p-4 rounded-xl border border-primary/10 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <div className="space-y-1">
                    <span className="text-[10px] text-primary/70 uppercase font-bold tracking-wider mb-1 block">From</span>
                    <p className="font-bold text-primary">{formatDateOrdinal(viewingLeave.startDate)}</p>
                  </div>
                  <div className="h-10 w-px bg-primary/20 mx-2" />
                  <div className="space-y-1 text-center px-4 py-1.5 bg-white rounded-lg border border-primary/20 shadow-xs">
                    <span className="text-[9px] text-muted-foreground uppercase font-bold tracking-wider block">Duration</span>
                    <p className="font-extrabold text-primary text-base">
                      {getLeaveDaysDisplay(viewingLeave)}
                    </p>
                    {viewingLeave.leavePeriod && viewingLeave.leavePeriod !== 'full_day' && (
                      <span className="text-[9px] font-semibold text-muted-foreground block capitalize">
                        {viewingLeave.leavePeriod.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>
                  <div className="h-10 w-px bg-primary/20 mx-2" />
                  <div className="space-y-1 text-right">
                    <span className="text-[10px] text-primary/70 uppercase font-bold tracking-wider mb-1 block">To</span>
                    <p className="font-bold text-primary">{formatDateOrdinal(viewingLeave.endDate)}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <Label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Reason for Leave</Label>
                <div className="p-4 bg-muted/30 rounded-xl border border-border/50 text-sm leading-relaxed whitespace-pre-wrap min-h-[100px] shadow-sm">
                  {viewingLeave.reason}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="pt-4 border-t">
            <Button className="w-full sm:w-auto px-8" onClick={() => setViewingLeave(null)}>
              Close Details
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Admin Action Dialogs */}
      <Dialog open={approvingLeave !== null} onOpenChange={(open) => !actionLoading && setApprovingLeave(open ? approvingLeave : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve Leave Request</DialogTitle>
            <DialogDescription>
              Are you sure you want to approve this {approvingLeave?.leaveType?.replace(/_/g, ' ')} for {approvingLeave ? getEmployeeName(approvingLeave.employeeId) : ''}?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={actionLoading} onClick={() => setApprovingLeave(null)}>Cancel</Button>
            <Button
              disabled={actionLoading}
              onClick={() => approvingLeave && updateLeaveStatus(approvingLeave.id, 'approved', true)}
            >
              {actionLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Approving...
                </>
              ) : (
                'Approve Request'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rejectingLeave !== null} onOpenChange={(open) => !actionLoading && setRejectingLeave(open ? rejectingLeave : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Leave Request</DialogTitle>
            <DialogDescription>
              Are you sure you want to reject this leave request? Needs to be justified to the employee.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={actionLoading} onClick={() => setRejectingLeave(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={actionLoading}
              onClick={() => rejectingLeave && updateLeaveStatus(rejectingLeave.id, 'rejected', false)}
            >
              {actionLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Rejecting...
                </>
              ) : (
                'Reject Request'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deletingLeave !== null} onOpenChange={(open) => !actionLoading && setDeletingLeave(open ? deletingLeave : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Leave Record</DialogTitle>
            <DialogDescription>
              This action cannot be undone. This will permanently delete the leave request.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={actionLoading} onClick={() => setDeletingLeave(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={actionLoading}
              onClick={() => deletingLeave && handleLeaveDelete(deletingLeave.id)}
            >
              {actionLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Confirm Delete'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}