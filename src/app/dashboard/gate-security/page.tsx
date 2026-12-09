'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Loader2,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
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
import { getStoredSessionToken } from '@/lib/client-session';
import {
  DEFAULT_VISITOR_TYPES,
  ID_PROOF_TYPES,
  ID_VERIFICATION_STATUSES,
  normalizeVisitorPhone,
} from '@/server/validation/visitors';

interface SecurityPassView {
  id: string;
  passNumber: string;
  visitorName: string;
  mobileNumber: string;
  company: string;
  visitorType: string;
  purpose: string;
  hostName: string;
  hostDepartment: string;
  scheduledStart: string;
  scheduledEnd: string;
  visitorCount: number;
  vehicleNumber: string;
  idProofType: string;
  idVerificationStatus: string;
  isWalkIn: boolean;
  status: string;
  effectiveStatus: string;
  overdue: boolean;
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInGate: string | null;
  checkOutGate: string | null;
}

interface GateActivityLog {
  id: string;
  pass_id: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  gate_location: string | null;
  remarks: string | null;
  created_at: string;
}

interface VerifyResponse {
  found: boolean;
  valid: boolean;
  canCheckIn: boolean;
  canCheckOut: boolean;
  validationMessage: string;
  pass?: SecurityPassView;
}

interface EmployeeHostOption {
  id: string;
  firstName: string;
  lastName: string;
  department?: string;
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
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function GateSecurityPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [summary, setSummary] = useState({
    expectedTodayCount: 0,
    currentlyInsideCount: 0,
    checkedOutTodayCount: 0,
    overdueCount: 0,
    pendingWalkInCount: 0,
  });
  const [expectedToday, setExpectedToday] = useState<SecurityPassView[]>([]);
  const [currentlyInside, setCurrentlyInside] = useState<SecurityPassView[]>([]);
  const [checkedOutToday, setCheckedOutToday] = useState<SecurityPassView[]>([]);
  const [overdueVisitors, setOverdueVisitors] = useState<SecurityPassView[]>([]);
  const [pendingWalkIns, setPendingWalkIns] = useState<SecurityPassView[]>([]);
  const [recentActivity, setRecentActivity] = useState<GateActivityLog[]>([]);
  const [hosts, setHosts] = useState<EmployeeHostOption[]>([]);

  const [activeTab, setActiveTab] = useState<'expected' | 'inside' | 'overdue' | 'checked_out' | 'activity'>('expected');

  // Scanner & Verification state
  const [scanQuery, setScanQuery] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);
  const [gateLocation, setGateLocation] = useState('Main Gate');
  const [idProofType, setIdProofType] = useState('Aadhaar Card');
  const [idVerificationStatus, setIdVerificationStatus] = useState('verified');
  const [gateRemarks, setGateRemarks] = useState('');

  // Camera QR scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Walk-In Modal state
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInCompany, setWalkInCompany] = useState('');
  const [walkInType, setWalkInType] = useState<string>(DEFAULT_VISITOR_TYPES[0]);
  const [walkInPurpose, setWalkInPurpose] = useState('');
  const [walkInHostId, setWalkInHostId] = useState('');
  const [walkInCount, setWalkInCount] = useState(1);
  const [walkInVehicle, setWalkInVehicle] = useState('');
  const [walkInIdType, setWalkInIdType] = useState('Aadhaar Card');
  const [walkInIdStatus, setWalkInIdStatus] = useState('pending');
  const [walkInNotes, setWalkInNotes] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const [dashRes, hostsRes] = await Promise.all([
        fetch('/api/gate-security/dashboard', { headers }),
        fetch('/api/employees?limit=150', { headers }).catch(() => null),
      ]);

      if (!dashRes.ok) {
        const err = await dashRes.json().catch(() => ({}));
        throw new Error(err?.error?.message || 'Unable to load Gate Security dashboard');
      }

      const json = await dashRes.json();
      setPermissions(json.permissions || {});
      setSummary(json.summary || {});
      setExpectedToday(json.expectedToday || []);
      setCurrentlyInside(json.currentlyInside || []);
      setCheckedOutToday(json.checkedOutToday || []);
      setOverdueVisitors(json.overdueVisitors || []);
      setPendingWalkIns(json.pendingWalkIns || []);
      setRecentActivity(json.recentActivity || []);

      if (hostsRes?.ok) {
        const empJson = await hostsRes.json();
        const rows = Array.isArray(empJson) ? empJson : empJson.data || [];
        setHosts(
          rows.map((e: any) => ({
            id: e.id,
            firstName: e.first_name || e.firstName || '',
            lastName: e.last_name || e.lastName || '',
            department: e.department || '',
          }))
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Gate Security');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const verifyPassQuery = useCallback(async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      toast.error('Enter a pass number, QR token, or mobile number');
      return;
    }
    setVerifying(true);
    try {
      const res = await fetch('/api/gate-security/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ query: trimmed }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Verification failed');
      setVerifyResult(json);
      if (json.pass?.idProofType) setIdProofType(json.pass.idProofType);
      if (json.pass?.idVerificationStatus) setIdVerificationStatus(json.pass.idVerificationStatus);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to verify visitor pass');
    } finally {
      setVerifying(false);
    }
  }, []);

  const startCameraScanner = async () => {
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) {
      toast.error('Camera QR scanning is not supported in this browser. Use manual pass search.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          const detector = new Detector({ formats: ['qr_code'] });
          const scanLoop = async () => {
            if (!streamRef.current || !videoRef.current) return;
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                const code = codes[0].rawValue;
                setScanQuery(code);
                stopCamera();
                await verifyPassQuery(code);
                return;
              }
            } catch {
              // ignore frame errors
            }
            if (streamRef.current) requestAnimationFrame(scanLoop);
          };
          requestAnimationFrame(scanLoop);
        }
      }, 100);
    } catch {
      toast.error('Unable to access camera. Check browser permissions or use manual search.');
      stopCamera();
    }
  };

  const handleCheckIn = async (passId: string) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/gate-security/check-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          passId,
          gateLocation: gateLocation.trim() || 'Main Gate',
          idProofType,
          idVerificationStatus,
          remarks: gateRemarks.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Check-in failed');
      toast.success('Visitor checked in');
      setGateRemarks('');
      setVerifyResult(null);
      await loadDashboard();
    } catch (err: any) {
      toast.error(err?.message || 'Check-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async (passId: string) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/gate-security/check-out', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          passId,
          gateLocation: gateLocation.trim() || 'Main Gate',
          remarks: gateRemarks.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Check-out failed');
      toast.success('Visitor checked out');
      setGateRemarks('');
      setVerifyResult(null);
      await loadDashboard();
    } catch (err: any) {
      toast.error(err?.message || 'Check-out failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPhone = normalizeVisitorPhone(walkInPhone);
    if (!walkInName.trim() || !walkInPurpose.trim()) {
      return toast.error('Visitor name and purpose are required');
    }
    if (!/^[6-9]\d{9}$/.test(normalizedPhone) && !/^\+?[1-9]\d{7,14}$/.test(normalizedPhone)) {
      return toast.error('Enter a valid 10-digit mobile number');
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/gate-security/walk-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          fullName: walkInName.trim(),
          mobileNumber: normalizedPhone,
          company: walkInCompany.trim(),
          visitorType: walkInType,
          purpose: walkInPurpose.trim(),
          hostEmployeeId: walkInHostId || undefined,
          visitorCount: Number(walkInCount) || 1,
          vehicleNumber: walkInVehicle.trim(),
          idProofType: walkInIdType,
          idVerificationStatus: walkInIdStatus,
          gateLocation: gateLocation.trim() || 'Main Gate',
          notes: walkInNotes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Walk-in registration failed');
      toast.success(json.message || 'Walk-in registered and pending approval');
      setWalkInOpen(false);
      setWalkInName('');
      setWalkInPhone('');
      setWalkInCompany('');
      setWalkInPurpose('');
      setWalkInVehicle('');
      setWalkInNotes('');
      await loadDashboard();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to register walk-in');
    } finally {
      setSubmitting(false);
    }
  };

  const tabRows =
    activeTab === 'expected'
      ? expectedToday
      : activeTab === 'inside'
        ? currentlyInside
        : activeTab === 'overdue'
          ? overdueVisitors
          : activeTab === 'checked_out'
            ? checkedOutToday
            : [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            Gate Security Terminal
          </h1>
          <p className="text-sm text-muted-foreground">
            Scan digital QR passes, verify visitor identity, and manage entry/exit logs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadDashboard} className="gap-1.5">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          {permissions['gate_security.walk_in'] && (
            <Button size="sm" onClick={() => setWalkInOpen(true)} className="gap-1.5">
              <UserPlus className="h-4 w-4" />
              Register Walk-In
            </Button>
          )}
        </div>
      </div>

      {/* KPI SUMMARY CARDS */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Users className="h-4 w-4" />
              Expected Visitors Today
            </CardDescription>
            <CardTitle className="text-2xl">{summary.expectedTodayCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-emerald-600">
              <UserCheck className="h-4 w-4" />
              Currently Inside
            </CardDescription>
            <CardTitle className="text-2xl">{summary.currentlyInsideCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              Checked Out Today
            </CardDescription>
            <CardTitle className="text-2xl">{summary.checkedOutTodayCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card className={summary.overdueCount > 0 ? 'border-amber-400' : ''}>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
              Overdue Visitors
            </CardDescription>
            <CardTitle className="text-2xl">{summary.overdueCount}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* QR SCANNER & PASS VERIFICATION */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <QrCode className="h-5 w-5 text-primary" />
            QR Pass Scanner & Manual Verification
          </CardTitle>
          <CardDescription>
            Scan a visitor QR code or search by pass number (e.g. VGP-...) or visitor mobile number.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
              <Input
                placeholder="Scan QR token, pass number, or 10-digit mobile..."
                value={scanQuery}
                onChange={(e) => setScanQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && verifyPassQuery(scanQuery)}
                className="pl-9"
              />
            </div>
            <Button onClick={() => verifyPassQuery(scanQuery)} disabled={verifying} className="gap-1.5">
              {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
              Verify Pass
            </Button>
            {cameraActive ? (
              <Button variant="destructive" onClick={stopCamera} className="gap-1.5">
                <CameraOff className="h-4 w-4" />
                Stop Camera
              </Button>
            ) : (
              <Button variant="outline" onClick={startCameraScanner} className="gap-1.5">
                <Camera className="h-4 w-4" />
                Scan QR Camera
              </Button>
            )}
          </div>

          {cameraActive && (
            <div className="rounded-lg border overflow-hidden max-w-md bg-black">
              <video ref={videoRef} className="w-full h-56 object-cover" muted playsInline />
            </div>
          )}

          {verifyResult && (
            <div
              className={`rounded-lg border p-4 space-y-4 ${
                verifyResult.valid
                  ? 'border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20'
                  : 'border-destructive/40 bg-destructive/5'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                <div>
                  <p className="font-semibold text-base">
                    {verifyResult.found && verifyResult.pass
                      ? `${verifyResult.pass.visitorName} (${verifyResult.pass.passNumber})`
                      : 'No Matching Pass'}
                  </p>
                  <p className="text-sm text-muted-foreground">{verifyResult.validationMessage}</p>
                </div>
                {verifyResult.pass && (
                  <Badge variant={verifyResult.valid ? 'default' : 'destructive'}>
                    {verifyResult.pass.effectiveStatus}
                  </Badge>
                )}
              </div>

              {verifyResult.pass && (
                <>
                  <div className="grid gap-2 text-sm md:grid-cols-3 border-t pt-3">
                    <p>
                      <strong>Host:</strong> {verifyResult.pass.hostName}
                    </p>
                    <p>
                      <strong>Purpose:</strong> {verifyResult.pass.purpose}
                    </p>
                    <p>
                      <strong>Type:</strong> {verifyResult.pass.visitorType}
                    </p>
                    <p>
                      <strong>Mobile:</strong> {verifyResult.pass.mobileNumber || '—'}
                    </p>
                    <p>
                      <strong>Visitors:</strong> {verifyResult.pass.visitorCount}
                    </p>
                    <p>
                      <strong>Window:</strong> {formatDateTime(verifyResult.pass.scheduledStart)} –{' '}
                      {formatDateTime(verifyResult.pass.scheduledEnd)}
                    </p>
                  </div>

                  {(verifyResult.canCheckIn || verifyResult.canCheckOut) && (
                    <div className="grid gap-3 md:grid-cols-4 border-t pt-3 items-end">
                      <div className="space-y-1">
                        <Label className="text-xs">Gate / Location</Label>
                        <Input value={gateLocation} onChange={(e) => setGateLocation(e.target.value)} />
                      </div>
                      {verifyResult.canCheckIn && (
                        <>
                          <div className="space-y-1">
                            <Label className="text-xs">ID Proof Type</Label>
                            <select
                              className="h-10 w-full rounded-md border bg-background px-2 text-sm"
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
                          <div className="space-y-1">
                            <Label className="text-xs">ID Verification</Label>
                            <select
                              className="h-10 w-full rounded-md border bg-background px-2 text-sm"
                              value={idVerificationStatus}
                              onChange={(e) => setIdVerificationStatus(e.target.value)}
                            >
                              {ID_VERIFICATION_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}
                      <div className="space-y-1">
                        <Label className="text-xs">Gate Remarks</Label>
                        <Input
                          placeholder="Optional remarks"
                          value={gateRemarks}
                          onChange={(e) => setGateRemarks(e.target.value)}
                        />
                      </div>
                      <div className="flex gap-2">
                        {verifyResult.canCheckIn && permissions['gate_security.check_in'] && (
                          <Button
                            disabled={submitting}
                            onClick={() => handleCheckIn(verifyResult.pass!.id)}
                            className="gap-1.5"
                          >
                            <LogIn className="h-4 w-4" />
                            Check In
                          </Button>
                        )}
                        {verifyResult.canCheckOut && permissions['gate_security.check_out'] && (
                          <Button
                            variant="secondary"
                            disabled={submitting}
                            onClick={() => handleCheckOut(verifyResult.pass!.id)}
                            className="gap-1.5"
                          >
                            <LogOut className="h-4 w-4" />
                            Check Out
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* PENDING WALK-IN BANNER */}
      {pendingWalkIns.length > 0 && (
        <Card className="border-amber-300 bg-amber-50/40 dark:bg-amber-950/20">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-600" />
              Walk-In Visitors Awaiting Host / Manager Approval ({pendingWalkIns.length})
            </CardTitle>
            <CardDescription>
              Walk-in visitors cannot be checked in until approved by an authorized host or manager.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {pendingWalkIns.map((w) => (
              <Badge key={w.id} variant="outline" className="py-1 px-2.5">
                {w.passNumber} • {w.visitorName} → Host: {w.hostName}
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}

      {/* GATE TABS */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          size="sm"
          variant={activeTab === 'expected' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('expected')}
        >
          Expected Today ({expectedToday.length})
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'inside' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('inside')}
        >
          Currently Inside ({currentlyInside.length})
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'overdue' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('overdue')}
        >
          Overdue ({overdueVisitors.length})
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'checked_out' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('checked_out')}
        >
          Checked Out Today ({checkedOutToday.length})
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'activity' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('activity')}
        >
          Recent Gate Activity ({recentActivity.length})
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading gate records...
        </div>
      ) : activeTab === 'activity' ? (
        <Card>
          <CardContent className="pt-6 space-y-2">
            {recentActivity.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No recent gate activity logged.</p>
            ) : (
              recentActivity.map((log) => (
                <div key={log.id} className="flex items-center justify-between border-b pb-2 text-sm">
                  <div>
                    <span className="font-medium capitalize">{log.action.replace(/_/g, ' ')}</span>
                    {log.gate_location && <span className="text-muted-foreground"> • {log.gate_location}</span>}
                    {log.remarks && <p className="text-xs text-muted-foreground">{log.remarks}</p>}
                  </div>
                  <span className="text-xs text-muted-foreground">{formatDateTime(log.created_at)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : tabRows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            No visitors in this category.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {tabRows.map((p) => (
            <Card key={p.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{p.visitorName}</CardTitle>
                    <CardDescription className="text-xs font-mono">
                      {p.passNumber} • {p.visitorType}
                    </CardDescription>
                  </div>
                  <Badge variant={p.overdue ? 'destructive' : 'secondary'}>
                    {p.overdue ? 'Overdue' : p.effectiveStatus}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>
                  <strong>Host:</strong> {p.hostName}
                  {p.hostDepartment ? ` (${p.hostDepartment})` : ''}
                </p>
                <p>
                  <strong>Purpose:</strong> {p.purpose}
                </p>
                <p>
                  <strong>Window:</strong> {formatDateTime(p.scheduledStart)} – {formatDateTime(p.scheduledEnd)}
                </p>
                <div className="flex gap-2 pt-2 border-t">
                  <Button size="sm" variant="outline" onClick={() => verifyPassQuery(p.passNumber)}>
                    Inspect
                  </Button>
                  {p.effectiveStatus === 'Approved' && permissions['gate_security.check_in'] && (
                    <Button size="sm" disabled={submitting} onClick={() => handleCheckIn(p.id)} className="gap-1">
                      <LogIn className="h-3.5 w-3.5" />
                      Check In
                    </Button>
                  )}
                  {p.status === 'Checked In' && permissions['gate_security.check_out'] && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={submitting}
                      onClick={() => handleCheckOut(p.id)}
                      className="gap-1"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Check Out
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* WALK-IN MODAL */}
      <Dialog open={walkInOpen} onOpenChange={setWalkInOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Register Walk-In Visitor</DialogTitle>
            <DialogDescription>
              Walk-in registrations enter Pending Approval status and require host/manager approval before gate check-in.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateWalkIn} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label>Visitor Full Name *</Label>
                <Input value={walkInName} onChange={(e) => setWalkInName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Mobile Number *</Label>
                <Input value={walkInPhone} onChange={(e) => setWalkInPhone(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Company</Label>
                <Input value={walkInCompany} onChange={(e) => setWalkInCompany(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Visitor Type</Label>
                <select
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={walkInType}
                  onChange={(e) => setWalkInType(e.target.value)}
                >
                  {DEFAULT_VISITOR_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Host Employee</Label>
                <select
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={walkInHostId}
                  onChange={(e) => setWalkInHostId(e.target.value)}
                >
                  <option value="">Select Host Employee</option>
                  {hosts.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.firstName} {h.lastName}
                      {h.department ? ` — ${h.department}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Number of Visitors</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={walkInCount}
                  onChange={(e) => setWalkInCount(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label>ID Proof Type</Label>
                <select
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={walkInIdType}
                  onChange={(e) => setWalkInIdType(e.target.value)}
                >
                  {ID_PROOF_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>ID Verification Status</Label>
                <select
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={walkInIdStatus}
                  onChange={(e) => setWalkInIdStatus(e.target.value)}
                >
                  {ID_VERIFICATION_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Vehicle Number</Label>
              <Input value={walkInVehicle} onChange={(e) => setWalkInVehicle(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Visit Purpose *</Label>
              <Textarea
                value={walkInPurpose}
                onChange={(e) => setWalkInPurpose(e.target.value)}
                rows={2}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Input value={walkInNotes} onChange={(e) => setWalkInNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setWalkInOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Walk-In Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

