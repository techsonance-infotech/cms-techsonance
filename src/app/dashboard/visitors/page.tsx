'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Filter,
  Loader2,
  Plus,
  Printer,
  QrCode,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getStoredSessionToken, getStoredUser } from '@/lib/client-session';
import { qrToSvgDataUri } from '@/lib/qr';
import {
  DEFAULT_VISITOR_TYPES,
  ID_PROOF_TYPES,
  ID_VERIFICATION_STATUSES,
  normalizeVisitorPhone,
} from '@/server/validation/visitors';

interface VisitorPolicy {
  allowedCategories: string[];
  requireApproval: boolean;
  preventSelfApproval: boolean;
  entryWindowBeforeMinutes: number;
  entryWindowAfterMinutes: number;
  maxVisitDurationHours: number;
  allowWalkIn: boolean;
  requireWalkInHostApproval: boolean;
}

interface EmployeeOption {
  id: string;
  userId?: string;
  firstName: string;
  lastName: string;
  email?: string;
  department?: string;
  designation?: string;
}

interface VisitorPassRecord {
  id: string;
  pass_number: string;
  qr_code_token: string;
  visitor_type: string;
  purpose: string;
  host_id: string | null;
  created_by: string | null;
  host_department: string | null;
  scheduled_start: string;
  scheduled_end: string;
  visitor_count: number;
  additional_visitors: Array<{ name: string; company?: string }>;
  vehicle_number: string | null;
  id_proof_type: string | null;
  id_verification_status: string | null;
  notes: string | null;
  status: string;
  effectiveStatus: string;
  approval_remarks: string | null;
  rejection_reason: string | null;
  is_walk_in: boolean;
  check_in_at: string | null;
  check_out_at: string | null;
  visitors?: {
    full_name: string;
    phone: string;
    email?: string | null;
    company?: string | null;
  } | null;
  host?: {
    id: string;
    first_name: string;
    last_name: string;
    email?: string;
  } | null;
}

const DEFAULT_POLICY: VisitorPolicy = {
  allowedCategories: [...DEFAULT_VISITOR_TYPES],
  requireApproval: true,
  preventSelfApproval: true,
  entryWindowBeforeMinutes: 30,
  entryWindowAfterMinutes: 120,
  maxVisitDurationHours: 12,
  allowWalkIn: true,
  requireWalkInHostApproval: true,
};

function statusBadgeVariant(status: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  switch (status) {
    case 'Approved':
    case 'Checked In':
      return 'default';
    case 'Rejected':
    case 'Cancelled':
    case 'Expired':
      return 'destructive';
    case 'Checked Out':
      return 'secondary';
    default:
      return 'outline';
  }
}

function getAuthHeaders(): Record<string, string> {
  const token = getStoredSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function formatDateTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function VisitorsManagementPage() {
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [passes, setPasses] = useState<VisitorPassRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [policy, setPolicy] = useState<VisitorPolicy>(DEFAULT_POLICY);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);

  const [activeTab, setActiveTab] = useState<'invitations' | 'create' | 'approvals' | 'policies'>('invitations');
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form state
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [visitorType, setVisitorType] = useState<string>(DEFAULT_VISITOR_TYPES[0]);
  const [purpose, setPurpose] = useState('');
  const [hostEmployeeId, setHostEmployeeId] = useState('');
  const [hostDepartment, setHostDepartment] = useState('');
  const [visitDate, setVisitDate] = useState(todayStr);
  const [arrivalTime, setArrivalTime] = useState('10:00');
  const [departureTime, setDepartureTime] = useState('12:00');
  const [visitorCount, setVisitorCount] = useState(1);
  const [additionalVisitorsText, setAdditionalVisitorsText] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [idProofType, setIdProofType] = useState<string>('None');
  const [idVerificationStatus, setIdVerificationStatus] = useState<string>('pending');
  const [notes, setNotes] = useState('');

  // Modals
  const [selectedPass, setSelectedPass] = useState<VisitorPassRecord | null>(null);
  const [approvalDialog, setApprovalDialog] = useState<{
    pass: VisitorPassRecord;
    action: 'Approve' | 'Reject';
  } | null>(null);
  const [approvalRemarks, setApprovalRemarks] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');

  // Policy editing state
  const [newCategory, setNewCategory] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const storedUser = getStoredUser();
      if (storedUser) {
        setCurrentUser((prev: any) => prev || storedUser);
      }

      const [meRes, passesRes, empRes, policyRes] = await Promise.all([
        fetch('/api/auth/me', { headers }).catch(() => null),
        fetch(`/api/visitors/passes?scope=${scope}`, { headers }),
        fetch('/api/employees?limit=200', { headers }).catch(() => null),
        fetch('/api/visitors/policies', { headers }).catch(() => null),
      ]);

      if (meRes?.ok) {
        const meJson = await meRes.json();
        const resolvedUser = meJson.user || meJson.data?.user || (meJson?.email || meJson?.id ? meJson : null);
        if (resolvedUser) setCurrentUser(resolvedUser);
      } else if (storedUser) {
        setCurrentUser(storedUser);
      }

      if (passesRes.ok) {
        const passJson = await passesRes.json();
        setPasses(Array.isArray(passJson.data) ? passJson.data : []);
        if (passJson.permissions) setPermissions(passJson.permissions);
        setMigrationPending(Boolean(passJson.migrationPending));
      } else {
        setPermissions((prev) => ({
          ...prev,
          'visitor.create': prev['visitor.create'] ?? true,
          'visitor.view_own': prev['visitor.view_own'] ?? true,
          'visitor.cancel': prev['visitor.cancel'] ?? true,
        }));
      }

      if (empRes?.ok) {
        const empJson = await empRes.json();
        const rows = Array.isArray(empJson) ? empJson : empJson.data || [];
        setEmployees(
          rows.map((e: any) => ({
            id: e.id,
            userId: e.user_id || e.userId,
            firstName: e.first_name || e.firstName || '',
            lastName: e.last_name || e.lastName || '',
            email: e.email,
            department: e.department || '',
            designation: e.designation || '',
          }))
        );
      }

      if (policyRes?.ok) {
        const polJson = await policyRes.json();
        if (polJson.data) {
          setPolicy({ ...DEFAULT_POLICY, ...polJson.data });
          if (Array.isArray(polJson.data.allowedCategories) && polJson.data.allowedCategories.length > 0) {
            setVisitorType((prev) =>
              polJson.data.allowedCategories.includes(prev) ? prev : polJson.data.allowedCategories[0]
            );
          }
        }
      }
    } catch (err) {
      console.error('Failed to load visitor management data', err);
      toast.error('Failed to load visitor management data');
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canSelectOtherHost = Boolean(permissions['visitor.view_all']);

  const currentUserEmployee = useMemo(() => {
    if (!currentUser || employees.length === 0) return null;
    const uid = currentUser.providerUserId || currentUser.id;
    const empId = currentUser.employeeId ? String(currentUser.employeeId) : null;
    const emailLower = String(currentUser.email || '').toLowerCase();
    return (
      employees.find(
        (e) =>
          (empId && String(e.id) === empId) ||
          (uid && e.userId && String(e.userId) === String(uid)) ||
          (emailLower && e.email && e.email.toLowerCase() === emailLower)
      ) || null
    );
  }, [currentUser, employees]);

  useEffect(() => {
    if (!currentUserEmployee) return;
    if (!canSelectOtherHost || !hostEmployeeId) {
      setHostEmployeeId(currentUserEmployee.id);
      if (currentUserEmployee.department) {
        setHostDepartment(currentUserEmployee.department);
      }
    }
  }, [currentUserEmployee, canSelectOtherHost, hostEmployeeId]);

  // Auto-populate host department when host employee changes
  const handleHostChange = (empId: string) => {
    setHostEmployeeId(empId);
    const match = employees.find((e) => e.id === empId || e.userId === empId);
    if (match?.department) {
      setHostDepartment(match.department);
    }
  };

  const isSecurityUser = useMemo(() => {
    const role = String(currentUser?.rawRole || currentUser?.role || '').toLowerCase();
    return ['security', 'gate_security', 'security_guard', 'security_officer'].includes(role);
  }, [currentUser]);

  const filteredPasses = useMemo(() => {
    return passes.filter((p) => {
      if (statusFilter !== 'all' && p.effectiveStatus !== statusFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        p.pass_number.toLowerCase().includes(q) ||
        (p.visitors?.full_name || '').toLowerCase().includes(q) ||
        (p.visitors?.phone || '').includes(q) ||
        (p.visitors?.company || '').toLowerCase().includes(q) ||
        (p.purpose || '').toLowerCase().includes(q)
      );
    });
  }, [passes, statusFilter, searchQuery]);

  const pendingApprovals = useMemo(() => {
    return passes.filter((p) => p.effectiveStatus === 'Pending Approval');
  }, [passes]);

  const isOwnPass = useCallback(
    (pass: VisitorPassRecord) => {
      const uid = currentUser?.providerUserId || currentUser?.id;
      if (!uid) return false;
      return pass.host_id === uid || pass.created_by === uid;
    },
    [currentUser]
  );

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return toast.error('Visitor full name is required');
    if (!purpose.trim() || purpose.trim().length < 3) return toast.error('Visit purpose is required');
    const normalizedPhone = normalizeVisitorPhone(mobileNumber);
    if (!/^[6-9]\d{9}$/.test(normalizedPhone) && !/^\+?[1-9]\d{7,14}$/.test(normalizedPhone)) {
      return toast.error('Enter a valid 10-digit mobile number');
    }
    if (departureTime <= arrivalTime) {
      return toast.error('Expected departure time must be later than arrival time');
    }

    const selectedEmp = employees.find((emp) => emp.id === hostEmployeeId || emp.userId === hostEmployeeId);
    const additionalVisitors = additionalVisitorsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name }));

    setSubmitting(true);
    try {
      const res = await fetch('/api/visitors/passes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobileNumber: normalizedPhone,
          email: email.trim(),
          company: company.trim(),
          visitorType,
          purpose: purpose.trim(),
          hostEmployeeId: selectedEmp?.id || undefined,
          hostUserId: selectedEmp?.userId || undefined,
          hostDepartment: hostDepartment.trim(),
          visitDate,
          expectedArrivalTime: arrivalTime,
          expectedDepartureTime: departureTime,
          visitorCount: Number(visitorCount) || 1,
          additionalVisitors,
          vehicleNumber: vehicleNumber.trim(),
          idProofType,
          idVerificationStatus,
          notes: notes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || json?.message || 'Failed to create visitor invitation');
      }

      toast.success(
        json.data?.status === 'Approved'
          ? `Pass ${json.data.pass_number} approved and generated`
          : `Invitation ${json.data?.pass_number} submitted for approval`
      );

      // Reset form
      setFullName('');
      setMobileNumber('');
      setEmail('');
      setCompany('');
      setPurpose('');
      setVehicleNumber('');
      setAdditionalVisitorsText('');
      setNotes('');
      setVisitorCount(1);
      setActiveTab('invitations');
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create invitation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelPass = async (pass: VisitorPassRecord) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/visitors/passes/${pass.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ reason: 'Cancelled by host/employee' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Unable to cancel invitation');
      toast.success(`Invitation ${pass.pass_number} cancelled`);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to cancel invitation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitApproval = async () => {
    if (!approvalDialog) return;
    if (approvalDialog.action === 'Reject' && !rejectionReason.trim()) {
      return toast.error('Rejection reason is required');
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/visitors/approvals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          passId: approvalDialog.pass.id,
          action: approvalDialog.action,
          remarks: approvalRemarks.trim(),
          rejectionReason: rejectionReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Approval update failed');
      toast.success(
        approvalDialog.action === 'Approve'
          ? `Pass ${approvalDialog.pass.pass_number} approved`
          : `Pass ${approvalDialog.pass.pass_number} rejected`
      );
      setApprovalDialog(null);
      setApprovalRemarks('');
      setRejectionReason('');
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to process approval');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePolicy = async () => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/visitors/policies', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify(policy),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to update visitor policy');
      toast.success('Visitor policy saved');
      if (json.data) setPolicy({ ...DEFAULT_POLICY, ...json.data });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save policy');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPassPdf = async (pass: VisitorPassRecord) => {
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, 148, 28, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(15);
      doc.text('DIGITAL VISITOR GATE PASS', 14, 14);
      doc.setFontSize(10);
      doc.text(`Pass #: ${pass.pass_number}`, 14, 22);

      doc.setTextColor(15, 23, 42);
      doc.setFontSize(12);
      doc.text(`Visitor: ${pass.visitors?.full_name || 'Visitor'}`, 14, 42);
      doc.setFontSize(10);
      doc.text(`Company: ${pass.visitors?.company || '—'}`, 14, 50);
      doc.text(`Visitor Type: ${pass.visitor_type}`, 14, 58);
      doc.text(
        `Host: ${pass.host ? `${pass.host.first_name} ${pass.host.last_name}`.trim() : '—'} (${pass.host_department || 'General'})`,
        14,
        66
      );
      doc.text(`Visit Window: ${formatDateTime(pass.scheduled_start)} - ${formatDateTime(pass.scheduled_end)}`, 14, 74);
      doc.text(`Status: ${pass.effectiveStatus}`, 14, 82);
      doc.text(`Reference Token: ${pass.qr_code_token}`, 14, 90);
      doc.save(`${pass.pass_number}.pdf`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to download PDF pass');
    }
  };

  if (!loading && isSecurityUser) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <ShieldAlert className="h-5 w-5" />
              Restricted Module
            </CardTitle>
            <CardDescription>
              Security accounts operate strictly inside the dedicated Gate Security terminal and do not have access to Visitor Invitation Management.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/dashboard/gate-security">
              <Button className="gap-2">
                <ShieldCheck className="h-4 w-4" />
                Open Gate Security Terminal
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <QrCode className="h-6 w-6 text-primary" />
            Visitor Gate Pass Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Create visitor invitations, track approvals, and issue digital QR gate passes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {permissions['visitor.create'] && (
            <Button onClick={() => setActiveTab('create')} className="gap-2">
              <Plus className="h-4 w-4" />
              New Invitation
            </Button>
          )}
          {permissions['gate_security.access'] && (
            <Link href="/dashboard/gate-security">
              <Button variant="outline" className="gap-2">
                <ShieldCheck className="h-4 w-4" />
                Gate Security
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Migration Pending Notice */}
      {migrationPending && (
        <Card className="border-amber-300 bg-amber-50/60 dark:bg-amber-950/20">
          <CardContent className="py-3 text-sm text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              Database migration <code>supabase/migrations/20261202_visitor_gate_pass_rbac.sql</code> has not been applied to Supabase yet. Run it in Supabase SQL Editor to enable full visitor pass creation, approvals, and gate logs.
            </span>
          </CardContent>
        </Card>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          variant={activeTab === 'invitations' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('invitations')}
          className="gap-2"
        >
          <Users className="h-4 w-4" />
          Invitations ({passes.length})
        </Button>
        {permissions['visitor.create'] && (
          <Button
            variant={activeTab === 'create' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('create')}
            className="gap-2"
          >
            <UserPlus className="h-4 w-4" />
            Create Invitation
          </Button>
        )}
        {permissions['visitor.approve'] && (
          <Button
            variant={activeTab === 'approvals' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('approvals')}
            className="gap-2"
          >
            <UserCheck className="h-4 w-4" />
            Approval Inbox
            {pendingApprovals.length > 0 && (
              <Badge variant="destructive" className="ml-1">
                {pendingApprovals.length}
              </Badge>
            )}
          </Button>
        )}
        {permissions['visitor.policy.manage'] && (
          <Button
            variant={activeTab === 'policies' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('policies')}
            className="gap-2"
          >
            <Settings2 className="h-4 w-4" />
            Visitor Policies
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading visitor records...
        </div>
      ) : (
        <>
          {/* INVITATIONS LIST */}
          {activeTab === 'invitations' && (
            <div className="space-y-4">
              <Card>
                <CardContent className="pt-6 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                  <div className="relative flex-1 max-w-md">
                    <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                      placeholder="Search pass #, visitor name, phone, company..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {permissions['visitor.view_all'] && (
                      <div className="flex items-center border rounded-md p-0.5">
                        <Button
                          size="sm"
                          variant={scope === 'mine' ? 'default' : 'ghost'}
                          onClick={() => setScope('mine')}
                        >
                          My Invitations
                        </Button>
                        <Button
                          size="sm"
                          variant={scope === 'all' ? 'default' : 'ghost'}
                          onClick={() => setScope('all')}
                        >
                          All Invitations
                        </Button>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <Filter className="h-4 w-4 text-muted-foreground" />
                      <select
                        className="h-9 rounded-md border bg-background px-3 text-sm"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                      >
                        <option value="all">All Statuses</option>
                        <option value="Pending Approval">Pending Approval</option>
                        <option value="Approved">Approved</option>
                        <option value="Checked In">Checked In</option>
                        <option value="Checked Out">Checked Out</option>
                        <option value="Rejected">Rejected</option>
                        <option value="Cancelled">Cancelled</option>
                        <option value="Expired">Expired</option>
                      </select>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {filteredPasses.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-muted-foreground">
                    No visitor invitations found for the selected filters.
                  </CardContent>
                </Card>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {filteredPasses.map((pass) => {
                    const canCancel =
                      (pass.effectiveStatus === 'Pending Approval' || pass.effectiveStatus === 'Approved') &&
                      (permissions['visitor.cancel'] || isOwnPass(pass));
                    return (
                      <Card key={pass.id} className="flex flex-col justify-between">
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <CardTitle className="text-base">{pass.visitors?.full_name || 'Visitor'}</CardTitle>
                              <CardDescription className="text-xs font-mono mt-0.5">
                                {pass.pass_number} • {pass.visitor_type}
                              </CardDescription>
                            </div>
                            <Badge variant={statusBadgeVariant(pass.effectiveStatus)}>
                              {pass.effectiveStatus}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                          <div className="space-y-1 text-muted-foreground">
                            <p>
                              <strong className="text-foreground">Purpose:</strong> {pass.purpose}
                            </p>
                            {pass.visitors?.company && (
                              <p>
                                <strong className="text-foreground">Company:</strong> {pass.visitors.company}
                              </p>
                            )}
                            <p className="flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5" />
                              {formatDateTime(pass.scheduled_start)}
                            </p>
                            <p className="flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5" />
                              Until {formatDateTime(pass.scheduled_end)}
                            </p>
                            {pass.host && (
                              <p>
                                <strong className="text-foreground">Host:</strong> {pass.host.first_name}{' '}
                                {pass.host.last_name}
                                {pass.host_department ? ` (${pass.host_department})` : ''}
                              </p>
                            )}
                          </div>

                          {pass.rejection_reason && (
                            <div className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                              <strong>Rejection reason:</strong> {pass.rejection_reason}
                            </div>
                          )}

                          {pass.approval_remarks && pass.effectiveStatus === 'Approved' && (
                            <div className="rounded-md bg-emerald-500/10 p-2 text-xs text-emerald-700 dark:text-emerald-300">
                              <strong>Remarks:</strong> {pass.approval_remarks}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-2 pt-2 border-t">
                            {pass.effectiveStatus === 'Approved' && (
                              <Button size="sm" variant="default" className="gap-1.5" onClick={() => setSelectedPass(pass)}>
                                <QrCode className="h-3.5 w-3.5" />
                                Digital Pass
                              </Button>
                            )}
                            {canCancel && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1.5 text-destructive"
                                disabled={submitting}
                                onClick={() => handleCancelPass(pass)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Cancel
                              </Button>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* CREATE INVITATION */}
          {activeTab === 'create' && (
            <Card>
              <CardHeader>
                <CardTitle>Create Visitor Invitation</CardTitle>
                <CardDescription>
                  Submit a visitor request. Once approved by an authorized manager, a secure digital QR pass will be issued.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateInvitation} className="space-y-6">
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label>Visitor Full Name <span className="text-red-500">*</span></Label>
                      <Input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Aarav Mehta"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Mobile Number <span className="text-red-500">*</span></Label>
                      <Input
                        value={mobileNumber}
                        onChange={(e) => setMobileNumber(e.target.value)}
                        placeholder="10-digit mobile number"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Email Address</Label>
                      <Input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="visitor@company.com"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Company / Organization</Label>
                      <Input
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="Organization name"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Visitor Type <span className="text-red-500">*</span></Label>
                      <select
                        className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                        value={visitorType}
                        onChange={(e) => setVisitorType(e.target.value)}
                      >
                        {policy.allowedCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Number of Visitors</Label>
                      <Input
                        type="number"
                        min={1}
                        max={50}
                        value={visitorCount}
                        onChange={(e) => setVisitorCount(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Host Employee</Label>
                      {canSelectOtherHost ? (
                        <select
                          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                          value={hostEmployeeId}
                          onChange={(e) => handleHostChange(e.target.value)}
                        >
                          <option value="">Myself / Default Host</option>
                          {employees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.firstName} {emp.lastName}
                              {emp.department ? ` — ${emp.department}` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          readOnly
                          className="bg-muted/50 cursor-not-allowed"
                          value={
                            currentUserEmployee
                              ? `${currentUserEmployee.firstName} ${currentUserEmployee.lastName}`.trim()
                              : `${currentUser?.firstName || ''} ${currentUser?.lastName || ''}`.trim() ||
                                currentUser?.email ||
                                'Current User'
                          }
                        />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label>Host Department</Label>
                      <Input
                        value={hostDepartment}
                        readOnly={!canSelectOtherHost && Boolean(currentUserEmployee?.department)}
                        className={!canSelectOtherHost && currentUserEmployee?.department ? 'bg-muted/50' : ''}
                        onChange={(e) => setHostDepartment(e.target.value)}
                        placeholder="Auto-populated from host"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Vehicle Number</Label>
                      <Input
                        value={vehicleNumber}
                        onChange={(e) => setVehicleNumber(e.target.value)}
                        placeholder="e.g. MH12AB1234"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Visit Date <span className="text-red-500">*</span></Label>
                      <Input
                        type="date"
                        min={todayStr}
                        value={visitDate}
                        onChange={(e) => setVisitDate(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Expected Arrival Time <span className="text-red-500">*</span></Label>
                      <Input
                        type="time"
                        value={arrivalTime}
                        onChange={(e) => setArrivalTime(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Expected Departure Time <span className="text-red-500">*</span></Label>
                      <Input
                        type="time"
                        value={departureTime}
                        onChange={(e) => setDepartureTime(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>ID Proof Type (No ID numbers stored)</Label>
                      <select
                        className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                        value={idProofType}
                        onChange={(e) => setIdProofType(e.target.value)}
                      >
                        {ID_PROOF_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>ID Verification Status</Label>
                      <select
                        className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                        value={idVerificationStatus}
                        onChange={(e) => setIdVerificationStatus(e.target.value)}
                      >
                        {ID_VERIFICATION_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s.charAt(0).toUpperCase() + s.slice(1)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Additional Visitors (comma-separated)</Label>
                      <Input
                        value={additionalVisitorsText}
                        onChange={(e) => setAdditionalVisitorsText(e.target.value)}
                        placeholder="Optional co-visitor names"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Visit Purpose <span className="text-red-500">*</span></Label>
                      <Textarea
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                        placeholder="Describe the purpose of the visit"
                        rows={3}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Additional Notes</Label>
                      <Textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Gate instructions, meeting room, escort notes..."
                        rows={3}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setActiveTab('invitations')}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={submitting} className="gap-2">
                      {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Submit Invitation
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* APPROVAL INBOX */}
          {activeTab === 'approvals' && permissions['visitor.approve'] && (
            <div className="space-y-4">
              {pendingApprovals.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-muted-foreground">
                    No pending visitor invitations awaiting approval.
                  </CardContent>
                </Card>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {pendingApprovals.map((pass) => {
                    const selfOwned = policy.preventSelfApproval && isOwnPass(pass);
                    return (
                      <Card key={pass.id}>
                        <CardHeader>
                          <div className="flex items-start justify-between">
                            <div>
                              <CardTitle className="text-base">{pass.visitors?.full_name || 'Visitor'}</CardTitle>
                              <CardDescription className="text-xs font-mono">
                                {pass.pass_number} • {pass.visitor_type}
                                {pass.is_walk_in ? ' • Walk-In' : ''}
                              </CardDescription>
                            </div>
                            <Badge variant="outline">Pending Approval</Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3 text-sm">
                          <p>
                            <strong>Purpose:</strong> {pass.purpose}
                          </p>
                          <p>
                            <strong>Visit Window:</strong> {formatDateTime(pass.scheduled_start)} —{' '}
                            {formatDateTime(pass.scheduled_end)}
                          </p>
                          <p>
                            <strong>Host:</strong>{' '}
                            {pass.host ? `${pass.host.first_name} ${pass.host.last_name}` : '—'} (
                            {pass.host_department || 'General'})
                          </p>
                          {selfOwned ? (
                            <p className="text-xs text-amber-600 dark:text-amber-400">
                              Self-approval is disabled by policy. Another authorized manager must review this invitation.
                            </p>
                          ) : (
                            <div className="flex gap-2 pt-2 border-t">
                              <Button
                                size="sm"
                                className="gap-1.5"
                                onClick={() => setApprovalDialog({ pass, action: 'Approve' })}
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="gap-1.5"
                                onClick={() => setApprovalDialog({ pass, action: 'Reject' })}
                              >
                                <XCircle className="h-4 w-4" />
                                Reject
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* POLICIES */}
          {activeTab === 'policies' && permissions['visitor.policy.manage'] && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileCheck2 className="h-5 w-5" />
                  Visitor Categories & Gate Policies
                </CardTitle>
                <CardDescription>
                  Configure allowed visitor categories, approval rules, and entry time windows.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label>Configured Visitor Categories</Label>
                  <div className="flex flex-wrap gap-2">
                    {policy.allowedCategories.map((cat) => (
                      <Badge key={cat} variant="secondary" className="gap-1.5 py-1 px-2.5">
                        {cat}
                        {policy.allowedCategories.length > 1 && (
                          <button
                            type="button"
                            className="ml-1 hover:text-destructive"
                            onClick={() =>
                              setPolicy((p) => ({
                                ...p,
                                allowedCategories: p.allowedCategories.filter((c) => c !== cat),
                              }))
                            }
                          >
                            ×
                          </button>
                        )}
                      </Badge>
                    ))}
                  </div>
                  <div className="flex gap-2 max-w-md pt-2">
                    <Input
                      placeholder="Add visitor category..."
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const trimmed = newCategory.trim();
                        if (!trimmed || policy.allowedCategories.includes(trimmed)) return;
                        setPolicy((p) => ({ ...p, allowedCategories: [...p.allowedCategories, trimmed] }));
                        setNewCategory('');
                      }}
                    >
                      Add
                    </Button>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Allowed Early Entry (mins)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={240}
                      value={policy.entryWindowBeforeMinutes}
                      onChange={(e) =>
                        setPolicy((p) => ({ ...p, entryWindowBeforeMinutes: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Allowed Late Entry Grace (mins)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={720}
                      value={policy.entryWindowAfterMinutes}
                      onChange={(e) =>
                        setPolicy((p) => ({ ...p, entryWindowAfterMinutes: Number(e.target.value) }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Max Visit Duration (hours)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={72}
                      value={policy.maxVisitDurationHours}
                      onChange={(e) =>
                        setPolicy((p) => ({ ...p, maxVisitDurationHours: Number(e.target.value) }))
                      }
                    />
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {[
                    { key: 'requireApproval', label: 'Require Manager Approval Before Issuing Pass' },
                    { key: 'preventSelfApproval', label: 'Prevent Employees From Approving Own Invitations' },
                    { key: 'allowWalkIn', label: 'Allow Security Walk-In Visitor Registration' },
                    { key: 'requireWalkInHostApproval', label: 'Require Host/Manager Approval for Walk-Ins' },
                  ].map((item) => (
                    <label key={item.key} className="flex items-center gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean((policy as any)[item.key])}
                        onChange={(e) => setPolicy((p) => ({ ...p, [item.key]: e.target.checked }))}
                      />
                      {item.label}
                    </label>
                  ))}
                </div>

                <div className="flex justify-end">
                  <Button onClick={handleSavePolicy} disabled={submitting}>
                    {submitting ? 'Saving...' : 'Save Visitor Policies'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* DIGITAL PASS MODAL */}
      <Dialog open={Boolean(selectedPass)} onOpenChange={(open) => !open && setSelectedPass(null)}>
        <DialogContent className="max-w-md">
          {selectedPass && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between">
                  <span>Digital Visitor Pass</span>
                  <Badge variant={statusBadgeVariant(selectedPass.effectiveStatus)}>
                    {selectedPass.effectiveStatus}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="font-mono">{selectedPass.pass_number}</DialogDescription>
              </DialogHeader>

              <div className="flex flex-col items-center space-y-4 py-2">
                <div className="rounded-xl border bg-white p-3 shadow-sm">
                  <img
                    src={qrToSvgDataUri(selectedPass.qr_code_token, 190)}
                    alt={`QR pass ${selectedPass.pass_number}`}
                    className="h-48 w-48"
                  />
                </div>
                <div className="w-full space-y-1.5 text-sm border-t pt-3">
                  <p>
                    <strong>Visitor:</strong> {selectedPass.visitors?.full_name}
                  </p>
                  {selectedPass.visitors?.company && (
                    <p>
                      <strong>Company:</strong> {selectedPass.visitors.company}
                    </p>
                  )}
                  <p>
                    <strong>Type:</strong> {selectedPass.visitor_type}
                  </p>
                  <p>
                    <strong>Host:</strong>{' '}
                    {selectedPass.host
                      ? `${selectedPass.host.first_name} ${selectedPass.host.last_name}`.trim()
                      : '—'}
                  </p>
                  <p>
                    <strong>Valid Window:</strong> {formatDateTime(selectedPass.scheduled_start)} —{' '}
                    {formatDateTime(selectedPass.scheduled_end)}
                  </p>
                </div>
              </div>

              <DialogFooter className="gap-2">
                <Button variant="outline" className="gap-1.5" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  Print
                </Button>
                <Button className="gap-1.5" onClick={() => handleDownloadPassPdf(selectedPass)}>
                  <Download className="h-4 w-4" />
                  Download PDF
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* APPROVAL / REJECT MODAL */}
      <Dialog open={Boolean(approvalDialog)} onOpenChange={(open) => !open && setApprovalDialog(null)}>
        <DialogContent>
          {approvalDialog && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {approvalDialog.action === 'Approve' ? 'Approve Visitor Invitation' : 'Reject Visitor Invitation'}
                </DialogTitle>
                <DialogDescription>
                  Pass {approvalDialog.pass.pass_number} for {approvalDialog.pass.visitors?.full_name}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                {approvalDialog.action === 'Reject' ? (
                  <div className="space-y-1.5">
                    <Label>Rejection Reason *</Label>
                    <Textarea
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Explain why this invitation is being rejected..."
                      rows={3}
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label>Approval Remarks (Optional)</Label>
                    <Textarea
                      value={approvalRemarks}
                      onChange={(e) => setApprovalRemarks(e.target.value)}
                      placeholder="Optional instructions for reception/security..."
                      rows={3}
                    />
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setApprovalDialog(null)}>
                  Cancel
                </Button>
                <Button
                  variant={approvalDialog.action === 'Reject' ? 'destructive' : 'default'}
                  disabled={submitting}
                  onClick={handleSubmitApproval}
                >
                  {submitting ? 'Processing...' : `Confirm ${approvalDialog.action}`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
