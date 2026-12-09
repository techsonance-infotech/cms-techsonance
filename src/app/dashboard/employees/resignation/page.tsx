'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  FileCheck2,
  ListTodo,
  Loader2,
  ShieldAlert,
  Undo2,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import { getStoredSessionToken } from '@/lib/client-session';

function addDays(dateStr: string, days: number) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

export default function EmployeeResignationPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [employee, setEmployee] = useState<any>(null);
  const [workflow, setWorkflow] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const today = new Date().toISOString().split('T')[0];
  const [noticePeriodDays, setNoticePeriodDays] = useState(30);
  const [lastWorkingDay, setLastWorkingDay] = useState(() => addDays(today, 30));
  const [reasonText, setReasonText] = useState('');

  const loadSelfOffboarding = async () => {
    setLoading(true);
    try {
      const token = getStoredSessionToken();
      const res = await fetch('/api/offboarding/self', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = await res.json();
        setEmployee(json.employee || null);
        setWorkflow(json.workflow || null);
        setTasks(Array.isArray(json.tasks) ? json.tasks : []);
        setAuditLogs(Array.isArray(json.auditLogs) ? json.auditLogs : []);
        if (json.employee?.notice_period !== undefined && json.employee?.notice_period !== null) {
          const np = Number(json.employee.notice_period);
          if (Number.isFinite(np) && np >= 0) {
            setNoticePeriodDays(np);
            setLastWorkingDay(addDays(today, np));
          }
        }
      }
    } catch {
      toast.error('Failed to load resignation status');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSelfOffboarding();
  }, []);

  const handleSubmitResignation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastWorkingDay || !reasonText.trim()) {
      toast.error('Please enter your proposed last working day and reason');
      return;
    }
    setSubmitting(true);
    try {
      const token = getStoredSessionToken();
      const res = await fetch('/api/offboarding/self', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          lastWorkingDay,
          reasonText: reasonText.trim(),
          noticePeriodDays,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit resignation');
      toast.success('Resignation submitted for Manager & HR review');
      setReasonText('');
      await loadSelfOffboarding();
    } catch (err: any) {
      toast.error(err.message || 'Could not submit resignation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    setWithdrawing(true);
    try {
      const token = getStoredSessionToken();
      const res = await fetch('/api/offboarding/self', {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Cannot withdraw resignation');
      toast.success('Resignation withdrawn');
      await loadSelfOffboarding();
    } catch (err: any) {
      toast.error(err.message || 'Withdrawal failed');
    } finally {
      setWithdrawing(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[40vh] text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading exit & notice tracker...
      </div>
    );
  }

  const isActiveWorkflow =
    workflow &&
    ['in_progress', 'active', 'under_review', 'completed'].includes(String(workflow.status));
  const draft = workflow?.draft_data || {};
  const lwd = draft.lastWorkingDay || lastWorkingDay;
  const daysRemaining = lwd
    ? Math.max(0, Math.ceil((new Date(`${lwd}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400000))
    : 0;
  const canWithdraw =
    workflow?.status === 'in_progress' &&
    ['Separation Request', 'Manager Review'].includes(String(workflow?.current_stage));

  const netFF =
    Number(draft.ffBasicSalary || 0) +
    Number(draft.ffNoticePay || 0) +
    Number(draft.ffLeaveEncash || 0) +
    Number(draft.ffGratuity || 0) -
    Number(draft.ffDeductions || 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto p-4 md:p-6">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-950 to-zinc-950 p-6 text-white border border-slate-800 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-black flex items-center gap-2.5">
            <UserX className="h-6 w-6 text-[#f87941]" />
            Self-Service Resignation & Notice Period Tracker
          </h1>
          <p className="text-xs text-slate-400">
            Submit voluntary separation, track notice period countdown, clearance checklist, and Full & Final (F&F) settlement.
          </p>
        </div>
        {employee && (
          <div className="text-xs bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-2.5">
            <div className="text-slate-400">Department / Designation</div>
            <div className="font-bold text-white">
              {employee.department || 'General'} · {employee.designation || 'Employee'}
            </div>
          </div>
        )}
      </div>

      {!isActiveWorkflow ? (
        <Card className="rounded-2xl border-border shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-bold">Submit Voluntary Resignation</CardTitle>
            <CardDescription className="text-xs">
              Your request will route directly to your Reporting Manager and HR Offboarding Center.
            </CardDescription>
          </CardHeader>
          <form onSubmit={handleSubmitResignation}>
            <CardContent className="space-y-4">
              {!employee && (
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs font-medium">
                  No employee profile was found linked to your user account. Please contact HR if you cannot submit.
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Applicable Notice Period (From Employee Record)</Label>
                  <Input
                    type="text"
                    readOnly
                    disabled
                    value={`${noticePeriodDays} Days`}
                    className="rounded-xl text-xs h-9 bg-muted/60 font-bold cursor-not-allowed"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Calculated Last Working Day</Label>
                  <Input
                    type="text"
                    readOnly
                    disabled
                    value={`${new Date(`${lastWorkingDay}T12:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} (${lastWorkingDay})`}
                    className="rounded-xl text-xs h-9 bg-muted/60 font-bold text-[#f87941] cursor-not-allowed"
                  />
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900/50 border border-border text-xs text-muted-foreground">
                Based on your <span className="font-bold text-foreground">{noticePeriodDays}-day</span> notice period, your Last Working Day will be{' '}
                <span className="font-bold text-[#f87941]">
                  {new Date(`${lastWorkingDay}T12:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                </span>.
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Reason for Separation *</Label>
                <Textarea
                  placeholder="Share your reason for leaving and transition notes..."
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                  required
                  className="rounded-xl text-xs min-h-[100px]"
                />
              </div>
            </CardContent>
            <CardFooter className="flex justify-between items-center border-t pt-4">
              <span className="text-[11px] text-muted-foreground">
                You can withdraw your resignation while it is in Manager Review.
              </span>
              <Button
                type="submit"
                disabled={submitting || !reasonText.trim()}
                className="bg-[#f87941] hover:bg-[#e06634] text-white font-bold text-xs rounded-xl"
              >
                {submitting ? 'Submitting...' : 'Submit Resignation'}
              </Button>
            </CardFooter>
          </form>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Notice Period Countdown & Status */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="rounded-2xl border-border">
              <CardContent className="pt-5 space-y-1">
                <div className="text-xs text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[#f87941]" /> Notice Period Countdown
                </div>
                <div className="text-3xl font-black text-foreground">{daysRemaining} Days</div>
                <div className="text-xs text-muted-foreground">
                  Last Working Day: <span className="font-bold text-foreground">{lwd || '-'}</span>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-border">
              <CardContent className="pt-5 space-y-1">
                <div className="text-xs text-muted-foreground font-semibold flex items-center gap-1.5">
                  <FileCheck2 className="h-4 w-4 text-indigo-500" /> Current Offboarding Stage
                </div>
                <div className="text-lg font-bold text-foreground">{workflow.current_stage}</div>
                <Badge className="text-[10px] font-bold uppercase bg-[#f87941]/15 text-[#f87941] border-none">
                  {workflow.status}
                </Badge>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-border">
              <CardContent className="pt-5 space-y-2">
                <div className="text-xs text-muted-foreground font-semibold flex items-center gap-1.5">
                  <DollarSign className="h-4 w-4 text-emerald-500" /> Full & Final (F&F) Estimate
                </div>
                <div className="text-2xl font-black text-emerald-600">
                  ₹{netFF.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {netFF > 0 ? 'Computed by HR Finance' : 'Pending Finance Clearance'}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Approval Chain */}
          <Card className="rounded-2xl border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold">Approval & Clearance Pipeline</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(workflow.approval_chain || []).map((step: any, idx: number) => (
                <div key={idx} className="p-3 rounded-xl border border-border bg-muted/30 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold">{step.name}</div>
                    <div className="text-[11px] text-muted-foreground capitalize">{step.role}</div>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      step.status === 'approved'
                        ? 'text-emerald-600 border-emerald-300'
                        : step.status === 'rejected'
                        ? 'text-rose-600 border-rose-300'
                        : 'text-amber-600 border-amber-300'
                    }
                  >
                    {step.status || 'pending'}
                  </Badge>
                </div>
              ))}
            </CardContent>
            {canWithdraw && (
              <CardFooter className="border-t pt-4 flex justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={withdrawing}
                  onClick={handleWithdraw}
                  className="rounded-xl text-xs font-bold text-rose-600 border-rose-200 hover:bg-rose-50"
                >
                  <Undo2 className="h-3.5 w-3.5 mr-1.5" />
                  {withdrawing ? 'Withdrawing...' : 'Withdraw Resignation'}
                </Button>
              </CardFooter>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

