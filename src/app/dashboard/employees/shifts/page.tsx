'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import {
  Clock, Calendar, Users, ArrowRightLeft, Sparkles, ShieldCheck,
  Plus, Check, XCircle, RefreshCw, SendHorizontal, Filter, BarChart3,
  Building2, Moon, Sun, Sunrise, Sunset, Sliders, DollarSign, Layers,
  AlertCircle, CheckCircle2, Zap, Inbox, Pencil, Trash2, ChevronLeft, ChevronRight
} from 'lucide-react';
import { toast } from 'sonner';
import { ContentSkeleton } from '@/components/ui/dashboard-skeleton';

const SHIFT_TYPES = [
  { id: 'general', name: 'General Shift (09:00 - 18:00)', icon: Sun, color: 'bg-blue-500/10 text-blue-600' },
  { id: 'morning', name: 'Morning Shift (06:00 - 15:00)', icon: Sunrise, color: 'bg-amber-500/10 text-amber-600' },
  { id: 'evening', name: 'Evening Shift (14:00 - 23:00)', icon: Sunset, color: 'bg-orange-500/10 text-orange-600' },
  { id: 'night', name: 'Night / Graveyard Shift (22:00 - 07:00)', icon: Moon, color: 'bg-purple-500/10 text-purple-600' },
  { id: 'split', name: 'Split Shift (Dual Block)', icon: Sliders, color: 'bg-indigo-500/10 text-indigo-600' },
  { id: 'rotational', name: 'Rotational Shift (Matrix)', icon: RefreshCw, color: 'bg-teal-500/10 text-teal-600' },
  { id: 'flexible', name: 'Flexible Shift (Core Hours)', icon: Clock, color: 'bg-emerald-500/10 text-emerald-600' },
  { id: 'custom', name: 'Custom Shift', icon: Sliders, color: 'bg-cyan-500/10 text-cyan-600' }
];

interface RosterEmp {
  id: string;
  name: string;
  email: string;
  department: string;
  designation: string;
}

interface ShiftDef {
  id: string;
  shift_code: string;
  name: string;
  shift_type: string;
  start_time: string;
  end_time: string;
  break_duration_minutes: number;
  differential_pay_percentage: number;
}

interface SwapReq {
  id: string;
  requesterName: string;
  targetName: string;
  requesterDate: string;
  targetDate: string;
  reason: string;
  status: string;
}

export default function ShiftManagementPage() {
  const [activeTab, setActiveTab] = useState('roster');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const [bulkAssigning, setBulkAssigning] = useState(false);

  // Dynamic API State
  const [roster, setRoster] = useState<RosterEmp[]>([]);
  const [shiftDefs, setShiftDefs] = useState<ShiftDef[]>([]);
  const [rosterAssignments, setRosterAssignments] = useState<any[]>([]);
  const [shiftSwaps, setShiftSwaps] = useState<SwapReq[]>([]);
  const [utilizationMetrics, setUtilizationMetrics] = useState({
    rosterCoveragePercent: '0%',
    nightShiftDifferentialHours: 0,
    restGapViolations: 0,
    fatigueScore: 100,
    labourLawComplianceScore: '100% Compliant (11h Rest Gaps Enforced)',
    pendingSwapsCount: 0
  });

  // Roster Week Navigation & Cell Edit State
  const [weekOffset, setWeekOffset] = useState(0);
  const [editingCell, setEditingCell] = useState<{ emp: RosterEmp; dateStr: string; assignment: any } | null>(null);
  const [cellShiftId, setCellShiftId] = useState('');
  const [cellWeeklyOff, setCellWeeklyOff] = useState(false);
  const [savingCell, setSavingCell] = useState(false);

  // Edit Shift Definition State
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);

  // New Swap Request Dialog State
  const [showSwapDialog, setShowSwapDialog] = useState(false);
  const [swapTargetUserId, setSwapTargetUserId] = useState('');
  const [swapRequesterDate, setSwapRequesterDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [swapTargetDate, setSwapTargetDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [swapReason, setSwapReason] = useState('');
  const [submittingSwap, setSubmittingSwap] = useState(false);

  // Bulk Assignment Dialog State
  const [showBulkDialog, setShowBulkDialog] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [targetShiftId, setTargetShiftId] = useState('');
  const [assignStartDate, setAssignStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [assignEndDate, setAssignEndDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]);

  // Create Shift Form State
  const [shiftName, setShiftName] = useState('');
  const [shiftType, setShiftType] = useState('general');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');
  const [breakMinutes, setBreakMinutes] = useState(60);
  const [diffPay, setDiffPay] = useState(0);

  // Fetch 100% Dynamic Data from Backend API
  const loadShiftDataFromApi = async () => {
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/shifts/management', {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });

      if (res.ok) {
        const data = await res.json();
        if (data.employeeRoster) setRoster(data.employeeRoster);
        if (data.shiftDefinitions) setShiftDefs(data.shiftDefinitions);
        if (data.rosterAssignments) setRosterAssignments(data.rosterAssignments);
        if (data.shiftSwaps) setShiftSwaps(data.shiftSwaps);
        if (data.utilizationMetrics) setUtilizationMetrics(data.utilizationMetrics);
      }
    } catch (err) {
      console.error('API Fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadShiftDataFromApi();
  }, []);

  // Submit Create Shift Definition
  const handleCreateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftName.trim() || shiftName.trim().length < 2) {
      toast.error('Shift Name must be at least 2 characters');
      return;
    }

    if (!startTime || !endTime) {
      toast.error('Please select both shift start time and end time');
      return;
    }

    if (startTime === endTime) {
      toast.error('Shift start time and end time cannot be identical');
      return;
    }

    const numBreak = Number(breakMinutes);
    if (isNaN(numBreak) || numBreak < 0) {
      toast.error('Break duration cannot be negative');
      return;
    }

    const numDiffPay = Number(diffPay);
    if (isNaN(numDiffPay) || numDiffPay < 0) {
      toast.error('Differential pay percentage cannot be negative');
      return;
    }

    setSubmitting(true);

    try {
      const token = localStorage.getItem('session_token');
      const payload = {
        name: shiftName.trim(),
        shiftType,
        startTime: `${startTime}:00`,
        endTime: `${endTime}:00`,
        breakDurationMinutes: Number(breakMinutes),
        differentialPayPercentage: Number(diffPay)
      };

      const res = await fetch('/api/shifts/management', {
        method: editingShiftId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify(editingShiftId ? { id: editingShiftId, ...payload } : payload)
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(resData.error || 'Failed to save shift');

      toast.success(resData.message || (editingShiftId ? 'Shift Definition updated!' : 'Shift Definition created successfully!'));
      await loadShiftDataFromApi();
      setShiftName('');
      setEditingShiftId(null);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Error saving shift');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditShift = (s: ShiftDef) => {
    setEditingShiftId(s.id);
    setShiftName(s.name);
    setShiftType(s.shift_type || 'general');
    setStartTime(String(s.start_time || '09:00:00').slice(0, 5));
    setEndTime(String(s.end_time || '18:00:00').slice(0, 5));
    setBreakMinutes(Number(s.break_duration_minutes ?? 60));
    setDiffPay(Number(s.differential_pay_percentage ?? 0));
  };

  const handleDeleteShift = async (id: string) => {
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch(`/api/shifts/management?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to delete shift');
      toast.success(json.message || 'Shift deleted');
      if (editingShiftId === id) {
        setEditingShiftId(null);
        setShiftName('');
      }
      await loadShiftDataFromApi();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete shift');
    }
  };

  const handleSaveCellAssignment = async () => {
    if (!editingCell) return;
    if (!cellWeeklyOff && !cellShiftId) {
      toast.error('Please select a shift or mark Weekly Off');
      return;
    }
    setSavingCell(true);
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/shifts/management', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          isRosterAssignment: true,
          userId: editingCell.emp.id,
          shiftId: cellWeeklyOff ? null : cellShiftId,
          rosterDate: editingCell.dateStr,
          isWeeklyOff: cellWeeklyOff,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to assign cell');
      toast.success(json.message || 'Roster slot updated');
      setEditingCell(null);
      await loadShiftDataFromApi();
    } catch (err: any) {
      toast.error(err.message || 'Could not update slot');
    } finally {
      setSavingCell(false);
    }
  };

  const handleClearCellAssignment = async () => {
    if (!editingCell?.assignment?.id) {
      setEditingCell(null);
      return;
    }
    setSavingCell(true);
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch(
        `/api/shifts/management?assignmentId=${encodeURIComponent(editingCell.assignment.id)}`,
        {
          method: 'DELETE',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to clear slot');
      toast.success('Roster slot cleared');
      setEditingCell(null);
      await loadShiftDataFromApi();
    } catch (err: any) {
      toast.error(err.message || 'Could not clear slot');
    } finally {
      setSavingCell(false);
    }
  };

  const handleCreateSwapRequest = async () => {
    if (!swapTargetUserId || !swapRequesterDate || !swapTargetDate) {
      toast.error('Please select colleague and both swap dates');
      return;
    }
    setSubmittingSwap(true);
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/shifts/management/swap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          targetUserId: swapTargetUserId,
          requesterDate: swapRequesterDate,
          targetDate: swapTargetDate,
          reason: swapReason.trim() || 'Peer Shift Swap',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to submit swap request');
      toast.success(json.message || 'Swap request submitted');
      setShowSwapDialog(false);
      setSwapReason('');
      await loadShiftDataFromApi();
    } catch (err: any) {
      toast.error(err.message || 'Could not submit swap request');
    } finally {
      setSubmittingSwap(false);
    }
  };

  // Execute Bulk Shift Roster Assignment
  const handleExecuteBulkAssignment = async () => {
    if (selectedUserIds.length === 0) {
      toast.error('Please select at least one employee for roster assignment');
      return;
    }

    if (!assignStartDate || !assignEndDate) {
      toast.error('Please select both start date and end date');
      return;
    }

    if (assignEndDate < assignStartDate) {
      toast.error('End date must be on or after start date');
      return;
    }

    setBulkAssigning(true);

    try {
      const token = localStorage.getItem('session_token');
      const payload = {
        isBulkAssignment: true,
        userIds: selectedUserIds,
        shiftId: targetShiftId || (shiftDefs[0]?.id || null),
        startDate: assignStartDate,
        endDate: assignEndDate
      };

      const res = await fetch('/api/shifts/management', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Bulk assignment failed');

      toast.success(data.message || 'Bulk Shift Roster Assignment completed!');
      setShowBulkDialog(false);
      setSelectedUserIds([]);
      await loadShiftDataFromApi();
    } catch (err: any) {
      toast.error(err.message || 'Error executing bulk assignment');
    } finally {
      setBulkAssigning(false);
    }
  };

  // AI Auto-Roster Generator
  const handleAutoGenerateRoster = async () => {
    setAutoGenerating(true);
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/shifts/management/auto-generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        }
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Auto-generation failed');
      toast.success(data.message || 'AI Roster auto-generated!');
      await loadShiftDataFromApi();
    } catch (err: any) {
      toast.error(err?.message || 'Auto-generation failed');
    } finally {
      setAutoGenerating(false);
    }
  };

  // Process Shift Swap Approval
  const handleApproveSwap = async (swapId: string, action: 'approve' | 'reject') => {
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/shifts/management/swap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ isApproval: true, swapId, action })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to process swap action');
      toast.success(data.message || `Swap ${action}d successfully!`);
      await loadShiftDataFromApi();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to process swap action');
    }
  };

  const toggleSelectUser = (id: string) => {
    if (selectedUserIds.includes(id)) {
      setSelectedUserIds(selectedUserIds.filter(x => x !== id));
    } else {
      setSelectedUserIds([...selectedUserIds, id]);
    }
  };

  const toggleSelectAllUsers = () => {
    if (selectedUserIds.length === roster.length) {
      setSelectedUserIds([]);
    } else {
      setSelectedUserIds(roster.map(e => e.id));
    }
  };

  if (loading) {
    return <ContentSkeleton />;
  }

  const weekDates = (() => {
    const now = new Date();
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1) + weekOffset * 7;
    const monday = new Date(now.getFullYear(), now.getMonth(), diff);
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return {
        dateStr: `${y}-${m}-${dd}`,
        label: `${d.toLocaleDateString('en-US', { weekday: 'short' })} (${d.getDate()})`,
        isWeekend: d.getDay() === 0 || d.getDay() === 6,
      };
    });
  })();

  return (
    <div className="space-y-6 max-w-[1700px] mx-auto p-4 md:p-6 text-slate-900 dark:text-slate-100 animate-fadeIn">

      {/* Hero Header Section */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-950 via-[#0f172a] to-zinc-950 p-6 md:p-8 border border-zinc-800 shadow-2xl">
        <div className="absolute right-0 top-0 -mr-12 -mt-12 h-64 w-64 rounded-full bg-[#f87941]/10 blur-3xl animate-pulse pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-[#f87941]/15 rounded-2xl border border-[#f87941]/30">
                <Clock className="h-7 w-7 text-[#f87941]" />
              </div>
              <div>
                <h1 className="text-2xl md:text-3xl font-black tracking-tight bg-gradient-to-r from-[#f87941] via-orange-400 to-amber-400 bg-clip-text text-transparent">
                  Enterprise Shift Management Engine
                </h1>
                <p className="text-slate-400 text-xs md:text-sm font-medium mt-0.5">
                  8 Shift Types, AI Auto-Rostering, Peer-to-Peer Swaps, Night Differential Pay (+15%) & Labour Law Rest-Gap Compliance
                </p>
              </div>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-3 text-center backdrop-blur-md">
              <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Active Employees</div>
              <div className="text-xl font-black text-white mt-0.5">{roster.length} Staff</div>
              <div className="text-[10px] text-emerald-400 flex items-center justify-center gap-0.5 mt-0.5">
                <CheckCircle2 className="h-2.5 w-2.5" /> Roster Synced
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-3 text-center backdrop-blur-md">
              <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Coverage Rate</div>
              <div className="text-xl font-black text-emerald-400 mt-0.5">{utilizationMetrics.rosterCoveragePercent}</div>
              <div className="text-[10px] text-emerald-400/80 mt-0.5">Optimal Coverage</div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-3 text-center backdrop-blur-md">
              <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Night Shift Pay</div>
              <div className="text-xl font-black text-purple-400 mt-0.5">+{shiftDefs.find(s => s.shift_type === 'night')?.differential_pay_percentage || 15}%</div>
              <div className="text-[10px] text-purple-400/80 mt-0.5">Differential Pay</div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-3 text-center backdrop-blur-md">
              <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Pending Swaps</div>
              <div className="text-xl font-black text-amber-400 mt-0.5">{utilizationMetrics.pendingSwapsCount}</div>
              <div className="text-[10px] text-amber-400/80 mt-0.5">Manager Review</div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-zinc-800 pb-2">
          <TabsList className="bg-slate-100 dark:bg-zinc-900/80 p-1 rounded-2xl border border-slate-200 dark:border-zinc-800 flex flex-wrap h-auto">
            <TabsTrigger value="roster" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
              <Users className="h-3.5 w-3.5" /> Shift Roster Grid & Assignments
            </TabsTrigger>
            <TabsTrigger value="definitions" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
              <Clock className="h-3.5 w-3.5" /> Shift Definitions & Differential Pay ({shiftDefs.length})
            </TabsTrigger>
            <TabsTrigger value="swaps" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
              <ArrowRightLeft className="h-3.5 w-3.5" /> Peer Shift Swaps & Requests ({shiftSwaps.length})
            </TabsTrigger>
            <TabsTrigger value="compliance" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
              <ShieldCheck className="h-3.5 w-3.5" /> AI Optimization & Labour Law
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleAutoGenerateRoster}
              disabled={autoGenerating}
              className="rounded-xl text-xs font-bold border-purple-500/30 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 flex items-center gap-1.5"
            >
              <Sparkles className={`h-3.5 w-3.5 ${autoGenerating ? 'animate-spin' : ''}`} />
              AI Auto-Roster Generator
            </Button>

            <Button
              size="sm"
              onClick={() => setShowBulkDialog(true)}
              className="bg-[#f87941] hover:bg-[#e06634] text-white font-extrabold text-xs h-9 px-4 rounded-xl flex items-center gap-1.5 shadow-md shadow-[#f87941]/20"
            >
              <Plus className="h-3.5 w-3.5" /> 1-Click Bulk Assignment
            </Button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* TAB 1: SHIFT ROSTER GRID & ASSIGNMENTS */}
        {/* ========================================================================= */}
        <TabsContent value="roster" className="space-y-6 m-0">
          <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
            <CardHeader className="pb-3 border-b">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <Calendar className="h-4.5 w-4.5 text-[#f87941]" /> Interactive Multi-Employee Shift Roster Grid
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Click any cell to assign a shift, mark Weekly Off, or clear a slot.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => setWeekOffset((w) => w - 1)} className="h-8 rounded-xl text-xs">
                    <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Prev Week
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setWeekOffset(0)} disabled={weekOffset === 0} className="h-8 rounded-xl text-xs">
                    This Week
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setWeekOffset((w) => w + 1)} className="h-8 rounded-xl text-xs">
                    Next Week <ChevronRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-semibold">
                <thead>
                  <tr className="bg-slate-50 dark:bg-zinc-900/60 text-slate-400 font-extrabold border-b uppercase text-[10px]">
                    <th className="p-4 px-6">Employee</th>
                    {weekDates.map((wd) => (
                      <th key={wd.dateStr} className={`p-4 ${wd.isWeekend ? 'text-purple-400' : ''}`}>
                        {wd.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-850">
                  {roster.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/30">
                      <td className="p-4 px-6">
                        <div className="font-extrabold text-slate-900 dark:text-slate-100 text-xs">{emp.name}</div>
                        <div className="text-[10px] text-slate-400">{emp.department} • {emp.designation}</div>
                      </td>

                      {weekDates.map(({ dateStr, isWeekend }) => {
                        const assignment = rosterAssignments.find(
                          (a) => String(a.user_id) === String(emp.id) && a.roster_date === dateStr
                        );
                        const shift = assignment?.shift_id
                          ? shiftDefs.find((s) => s.id === assignment.shift_id)
                          : null;

                        const openCellEditor = () => {
                          setEditingCell({ emp, dateStr, assignment: assignment || null });
                          setCellWeeklyOff(Boolean(assignment?.is_weekly_off));
                          setCellShiftId(assignment?.shift_id || shiftDefs[0]?.id || '');
                        };

                        return (
                          <td
                            key={dateStr}
                            onClick={openCellEditor}
                            className="p-3 cursor-pointer hover:bg-[#f87941]/5 transition-colors"
                            title="Click to edit shift assignment"
                          >
                            {assignment ? (
                              assignment.is_weekly_off ? (
                                <Badge className="bg-slate-100 dark:bg-zinc-800 text-slate-400 border-none font-bold text-[9px]">
                                  Weekly Off
                                </Badge>
                              ) : (
                                <Badge className="bg-blue-500/10 text-blue-600 border-none font-bold text-[9px] px-2 py-1">
                                  {shift ? `${shift.name} (${shift.start_time.slice(0, 5)}-${shift.end_time.slice(0, 5)})` : 'Assigned'}
                                </Badge>
                              )
                            ) : isWeekend ? (
                              <Badge className="bg-slate-100 dark:bg-zinc-800 text-slate-400 border-none font-bold text-[9px]">
                                Weekly Off
                              </Badge>
                            ) : (
                              <Badge className="bg-slate-100 dark:bg-zinc-800 text-slate-400/60 border-none font-bold text-[9px]">
                                + Assign
                              </Badge>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 2: SHIFT DEFINITIONS & DIFFERENTIAL PAY */}
        {/* ========================================================================= */}
        <TabsContent value="definitions" className="space-y-6 m-0">
          <div className="grid grid-cols-12 gap-6">

            {/* Left Column: Create Shift Form */}
            <div className="col-span-12 lg:col-span-5 space-y-6">
              <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
                <CardHeader className="pb-3 border-b">
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <Plus className="h-4.5 w-4.5 text-[#f87941]" /> {editingShiftId ? 'Edit Shift Definition' : 'Create Shift Definition & Differential Pay'}
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Shift Name</label>
                    <Input
                      value={shiftName}
                      onChange={e => setShiftName(e.target.value)}
                      placeholder="e.g. US Night Graveyard Shift / Morning Alpha..."
                      className="rounded-xl text-xs font-semibold h-10 border-slate-200 dark:border-zinc-800"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Shift Type (8 Types)</label>
                      <Select value={shiftType} onValueChange={setShiftType}>
                        <SelectTrigger className="rounded-xl text-xs font-semibold h-10 border-slate-200 dark:border-zinc-800">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {SHIFT_TYPES.map(s => (
                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Differential Pay (+%)</label>
                      <Input
                        type="number"
                        value={diffPay}
                        onChange={e => setDiffPay(Number(e.target.value))}
                        placeholder="15 for Night Shift (+15%)"
                        className="rounded-xl text-xs font-mono font-bold h-10 border-purple-500/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Start Time</label>
                      <Input
                        type="time"
                        value={startTime}
                        onChange={e => setStartTime(e.target.value)}
                        className="rounded-xl text-xs font-mono font-bold h-9"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">End Time</label>
                      <Input
                        type="time"
                        value={endTime}
                        onChange={e => setEndTime(e.target.value)}
                        className="rounded-xl text-xs font-mono font-bold h-9"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Break (Mins)</label>
                      <Input
                        type="number"
                        value={breakMinutes}
                        onChange={e => setBreakMinutes(Number(e.target.value))}
                        className="rounded-xl text-xs font-mono font-bold h-9"
                      />
                    </div>
                  </div>
                </CardContent>
                <CardFooter className="bg-slate-50 dark:bg-zinc-900/40 border-t p-4 rounded-b-3xl flex justify-between items-center gap-2">
                  <div className="text-xs text-slate-500 font-medium">
                    Supports Night, Split &amp; Flexi shifts.
                  </div>
                  <div className="flex items-center gap-2">
                    {editingShiftId && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setEditingShiftId(null);
                          setShiftName('');
                        }}
                        className="rounded-2xl text-xs font-bold h-11 px-4"
                      >
                        Cancel
                      </Button>
                    )}
                    <Button
                      onClick={handleCreateShift}
                      disabled={submitting}
                      className="bg-[#f87941] hover:bg-[#e06634] text-white font-extrabold text-xs h-11 px-6 rounded-2xl flex items-center gap-2 shadow-lg shadow-[#f87941]/20"
                    >
                      {submitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
                      {editingShiftId ? 'Update Shift' : 'Create Shift'}
                    </Button>
                  </div>
                </CardFooter>
              </Card>
            </div>

            {/* Right Column: Shift Definitions List */}
            <div className="col-span-12 lg:col-span-7 space-y-6">
              <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
                <CardHeader className="pb-3 border-b">
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <Clock className="h-4.5 w-4.5 text-[#f87941]" /> Configured Shift Templates & Pay Allowances
                  </CardTitle>
                </CardHeader>

                <CardContent className="p-0 overflow-x-auto">
                  {shiftDefs.length > 0 ? (
                    <table className="w-full text-left border-collapse text-xs font-semibold">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-zinc-900/60 text-slate-400 font-extrabold border-b uppercase text-[10px]">
                          <th className="p-4 px-6">Shift Name & Code</th>
                          <th className="p-4">Type</th>
                          <th className="p-4">Work Hours</th>
                          <th className="p-4">Break</th>
                          <th className="p-4">Differential Pay</th>
                          <th className="p-4 text-right pr-6">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-850">
                        {shiftDefs.map(s => (
                          <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/30">
                            <td className="p-4 px-6">
                              <div className="font-extrabold text-slate-900 dark:text-slate-100 text-xs">{s.name}</div>
                              <div className="font-mono text-[10px] text-slate-400">{s.shift_code}</div>
                            </td>

                            <td className="p-4">
                              <Badge className="bg-[#f87941]/10 text-[#f87941] border-none font-bold text-[9px] capitalize">
                                {s.shift_type}
                              </Badge>
                            </td>

                            <td className="p-4 font-mono font-bold text-slate-800 dark:text-slate-200">
                              {s.start_time.substring(0, 5)} - {s.end_time.substring(0, 5)}
                            </td>

                            <td className="p-4 font-mono text-slate-500">
                              {s.break_duration_minutes} mins
                            </td>

                            <td className="p-4 font-mono font-black text-purple-600">
                              {s.differential_pay_percentage > 0 ? `+${s.differential_pay_percentage}% Pay` : 'Standard'}
                            </td>

                            <td className="p-4 text-right pr-6">
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="ghost" size="sm" onClick={() => handleEditShift(s)} className="h-7 px-2">
                                  <Pencil className="h-3.5 w-3.5 text-slate-500" />
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => handleDeleteShift(s.id)} className="h-7 px-2">
                                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="p-12 text-center space-y-3">
                      <Inbox className="h-10 w-10 text-slate-300 mx-auto" />
                      <div className="font-extrabold text-slate-700 dark:text-slate-300 text-sm">No custom shift definitions created yet</div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

          </div>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 3: PEER SHIFT SWAPS & REQUESTS */}
        {/* ========================================================================= */}
        <TabsContent value="swaps" className="space-y-6 m-0">
          <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
            <CardHeader className="pb-3 border-b flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base font-black flex items-center gap-2">
                <ArrowRightLeft className="h-4.5 w-4.5 text-[#f87941]" /> Peer-to-Peer Shift Swap &amp; Request Pipeline
              </CardTitle>
              <Button size="sm" onClick={() => setShowSwapDialog(true)} className="bg-[#f87941] hover:bg-[#e06634] text-white text-xs font-bold rounded-xl h-8">
                <Plus className="h-3.5 w-3.5 mr-1" /> New Swap Request
              </Button>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              {shiftSwaps.length > 0 ? (
                <table className="w-full text-left border-collapse text-xs font-semibold">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-zinc-900/60 text-slate-400 font-extrabold border-b uppercase text-[10px]">
                      <th className="p-4 px-6">Requester & Target Employee</th>
                      <th className="p-4">Swap Dates</th>
                      <th className="p-4">Reason</th>
                      <th className="p-4">Status</th>
                      <th className="p-4 text-right pr-6">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-850">
                    {shiftSwaps.map(sw => (
                      <tr key={sw.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/30">
                        <td className="p-4 px-6">
                          <div className="font-extrabold text-slate-900 dark:text-slate-100 text-xs">{sw.requesterName} &lt;-&gt; {sw.targetName}</div>
                        </td>

                        <td className="p-4 font-mono text-slate-500">
                          {sw.requesterDate} &lt;-&gt; {sw.targetDate}
                        </td>

                        <td className="p-4 text-slate-600 dark:text-slate-300">
                          {sw.reason}
                        </td>

                        <td className="p-4">
                          <Badge className={`border-none font-bold text-[9px] ${
                            sw.status === 'Approved' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'
                          }`}>
                            {sw.status}
                          </Badge>
                        </td>

                        <td className="p-4 text-right pr-6">
                          {sw.status === 'Pending' && (
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                onClick={() => handleApproveSwap(sw.id, 'approve')}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[10px] h-7 px-3 rounded-lg"
                              >
                                Approve
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleApproveSwap(sw.id, 'reject')}
                                className="text-rose-600 border-rose-500/30 font-bold text-[10px] h-7 px-3 rounded-lg"
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="p-12 text-center space-y-3">
                  <Inbox className="h-10 w-10 text-slate-300 mx-auto" />
                  <div className="font-extrabold text-slate-700 dark:text-slate-300 text-sm">No active shift swap requests pending</div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 4: AI OPTIMIZATION & LABOUR LAW */}
        {/* ========================================================================= */}
        <TabsContent value="compliance" className="space-y-6 m-0">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

            <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <ShieldCheck className="h-4.5 w-4.5 text-emerald-500" /> Labour Law Rest-Gap Rules
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2 text-xs font-semibold">
                <div className="text-slate-500">Enforces mandatory 11-hour rest periods between consecutive shifts and max 48-hour weekly work caps.</div>
                <Badge className={`${utilizationMetrics.restGapViolations === 0 ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'} border-none font-bold text-[10px]`}>
                  {utilizationMetrics.labourLawComplianceScore}
                </Badge>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <DollarSign className="h-4.5 w-4.5 text-purple-500" /> Night Differential Pay
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2 text-xs font-semibold">
                <div className="text-slate-500">Calculates night shift differential allowance (+15%) for hours worked between 22:00 and 06:00.</div>
                <div className="font-mono font-black text-purple-600">{utilizationMetrics.nightShiftDifferentialHours} Night Differential Hours Logged</div>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <Sparkles className="h-4.5 w-4.5 text-[#f87941]" /> AI Roster Fatigue Score
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-3 text-xs font-semibold">
                <div className="text-slate-500">AI monitors consecutive night shift rotations to prevent employee burnout.</div>
                <Progress value={utilizationMetrics.fatigueScore} className="h-2" />
                <div className="text-[10px] text-emerald-500">Fatigue Index: {utilizationMetrics.fatigueScore}% Health</div>
              </CardContent>
            </Card>

          </div>
        </TabsContent>

      </Tabs>

      {/* Bulk Shift Roster Assignment Dialog */}
      <Dialog open={showBulkDialog} onOpenChange={setShowBulkDialog}>
        <DialogContent className="rounded-3xl max-w-lg border-slate-200 dark:border-zinc-800">
          <DialogHeader>
            <DialogTitle className="text-base font-black">1-Click Bulk Shift Roster Assignment</DialogTitle>
            <DialogDescription className="text-xs">
              Select employees and date range to assign a shift pattern in bulk.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Select Target Shift</label>
              <Select value={targetShiftId} onValueChange={setTargetShiftId}>
                <SelectTrigger className="rounded-xl text-xs font-semibold h-10 border-slate-200 dark:border-zinc-800">
                  <SelectValue placeholder="Select Shift Template" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {shiftDefs.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name} ({s.start_time.substring(0,5)}-{s.end_time.substring(0,5)})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold">Start Date</label>
                <Input type="date" value={assignStartDate} onChange={e => setAssignStartDate(e.target.value)} className="rounded-xl text-xs h-9" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold">End Date</label>
                <Input type="date" value={assignEndDate} onChange={e => setAssignEndDate(e.target.value)} className="rounded-xl text-xs h-9" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs font-bold">
                <span>Select Employees ({selectedUserIds.length} / {roster.length})</span>
                <Button variant="ghost" size="sm" onClick={toggleSelectAllUsers} className="text-[10px] h-6">
                  {selectedUserIds.length === roster.length ? 'Deselect All' : 'Select All'}
                </Button>
              </div>
              <div className="max-h-40 overflow-y-auto border rounded-2xl p-3 space-y-2 text-xs">
                {roster.map(e => (
                  <div key={e.id} className="flex items-center gap-2">
                    <Checkbox checked={selectedUserIds.includes(e.id)} onCheckedChange={() => toggleSelectUser(e.id)} />
                    <span className="font-semibold">{e.name} ({e.department})</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowBulkDialog(false)} className="rounded-xl text-xs font-bold">
              Cancel
            </Button>
            <Button
              onClick={handleExecuteBulkAssignment}
              disabled={bulkAssigning}
              className="bg-[#f87941] hover:bg-[#e06634] text-white font-bold text-xs rounded-xl"
            >
              Assign Roster
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cell Shift Assignment Dialog */}
      <Dialog open={!!editingCell} onOpenChange={(open) => !open && setEditingCell(null)}>
        <DialogContent className="rounded-3xl max-w-md border-slate-200 dark:border-zinc-800">
          <DialogHeader>
            <DialogTitle className="text-base font-black">Assign Roster Slot</DialogTitle>
            <DialogDescription className="text-xs">
              {editingCell ? `${editingCell.emp.name} — ${editingCell.dateStr}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <Checkbox checked={cellWeeklyOff} onCheckedChange={(val) => setCellWeeklyOff(Boolean(val))} />
              Mark as Weekly Off
            </label>
            {!cellWeeklyOff && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold">Select Shift Template</label>
                <Select value={cellShiftId} onValueChange={setCellShiftId}>
                  <SelectTrigger className="rounded-xl text-xs h-10">
                    <SelectValue placeholder="Select Shift" />
                  </SelectTrigger>
                  <SelectContent>
                    {shiftDefs.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.start_time.slice(0, 5)}-{s.end_time.slice(0, 5)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter className="flex justify-between gap-2">
            {editingCell?.assignment?.id && (
              <Button variant="outline" onClick={handleClearCellAssignment} disabled={savingCell} className="rounded-xl text-xs text-rose-600 border-rose-200">
                Clear Slot
              </Button>
            )}
            <div className="flex gap-2 ml-auto">
              <Button variant="outline" onClick={() => setEditingCell(null)} className="rounded-xl text-xs">
                Cancel
              </Button>
              <Button onClick={handleSaveCellAssignment} disabled={savingCell} className="bg-[#f87941] hover:bg-[#e06634] text-white rounded-xl text-xs font-bold">
                {savingCell ? 'Saving...' : 'Save Slot'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New Shift Swap Request Dialog */}
      <Dialog open={showSwapDialog} onOpenChange={setShowSwapDialog}>
        <DialogContent className="rounded-3xl max-w-md border-slate-200 dark:border-zinc-800">
          <DialogHeader>
            <DialogTitle className="text-base font-black">Request Peer Shift Swap</DialogTitle>
            <DialogDescription className="text-xs">
              Select a colleague and swap dates for manager approval.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-bold">Colleague *</label>
              <Select value={swapTargetUserId} onValueChange={setSwapTargetUserId}>
                <SelectTrigger className="rounded-xl text-xs h-10">
                  <SelectValue placeholder="Select Employee" />
                </SelectTrigger>
                <SelectContent>
                  {roster.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.name} ({emp.department})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold">Your Shift Date *</label>
                <Input type="date" value={swapRequesterDate} onChange={(e) => setSwapRequesterDate(e.target.value)} className="rounded-xl text-xs h-9" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold">Colleague Date *</label>
                <Input type="date" value={swapTargetDate} onChange={(e) => setSwapTargetDate(e.target.value)} className="rounded-xl text-xs h-9" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold">Reason</label>
              <Textarea value={swapReason} onChange={(e) => setSwapReason(e.target.value)} placeholder="Reason for shift swap..." className="rounded-xl text-xs" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSwapDialog(false)} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button onClick={handleCreateSwapRequest} disabled={submittingSwap} className="bg-[#f87941] hover:bg-[#e06634] text-white rounded-xl text-xs font-bold">
              {submittingSwap ? 'Submitting...' : 'Submit Swap'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
