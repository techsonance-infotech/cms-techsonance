'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Download,
  ExternalLink,
  FileText,
  IndianRupee,
  Landmark,
  Loader2,
  Printer,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ContentSkeleton } from '@/components/ui/dashboard-skeleton';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  SalarySlipPreview,
  type SalarySlipCompanySettings,
} from '@/components/payroll/salary-slip-preview';
import { getStoredSessionToken } from '@/lib/client-session';

interface PayrollRecord {
  id: number;
  employeeId: number;
  month: string;
  year: number;
  baseSalary: number | string;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  leaveDays: number;
  totalWorkingDays: number;
  calculatedSalary: number | string;
  deductions: number | string;
  bonuses: number | string;
  netSalary: number | string;
  status: string;
  generatedAt: string | null;
  paidAt: string | null;
  notes?: string | null;
}

interface EmployeeSalaryProfile {
  employeeRecordId: number | null;
  firstName: string;
  lastName: string;
  employeeId?: string;
  department?: string;
  designation?: string;
  employmentType?: string;
  dateOfJoining?: string | null;
  panNumber?: string | null;
  salary?: number | null;
  ctc?: number | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  ifscCode?: string | null;
  pfNumber?: string | null;
  uanNumber?: string | null;
}

function getAuthHeaders(): Record<string, string> {
  const token = getStoredSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function formatINR(value: number | string | null | undefined) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatStatusBadge(status: string) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'paid') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
        PAID
      </span>
    );
  }
  if (normalized === 'approved') {
    return (
      <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">
        APPROVED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
      {normalized || 'PENDING'}
    </span>
  );
}

export default function EmployeeSalaryPage() {
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [profile, setProfile] = useState<EmployeeSalaryProfile | null>(null);
  const [companySettings, setCompanySettings] = useState<SalarySlipCompanySettings>({});
  const [payrolls, setPayrolls] = useState<PayrollRecord[]>([]);
  const [previewSlip, setPreviewSlip] = useState<PayrollRecord | null>(null);
  const [pendingDownloadSlip, setPendingDownloadSlip] = useState<PayrollRecord | null>(null);

  const [yearFilter, setYearFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const loadSalaryData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const [meRes, compRes, wsRes] = await Promise.all([
        fetch('/api/auth/me', { headers }),
        fetch('/api/company-settings', { headers, credentials: 'include' }).catch(() => null),
        fetch('/api/workspace-settings', { headers, credentials: 'include' }).catch(() => null),
      ]);

      if (!meRes.ok) throw new Error('Failed to load user session');
      const meJson = await meRes.json();
      const user = meJson?.user || meJson;

      setProfile({
        employeeRecordId: user?.employeeRecordId ? Number(user.employeeRecordId) : null,
        firstName: user?.firstName || '',
        lastName: user?.lastName || '',
        employeeId: user?.employeeId || '',
        department: user?.department || '',
        designation: user?.designation || '',
        employmentType: user?.employmentType || 'Full Time',
        dateOfJoining: user?.dateOfJoining || null,
        panNumber: user?.panNumber || null,
        salary: user?.salary ?? null,
        ctc: user?.ctc ?? null,
        bankName: user?.bankName || null,
        bankAccountNumber: user?.bankAccountNumber || null,
        ifscCode: user?.ifscCode || null,
        pfNumber: user?.pfNumber || null,
        uanNumber: user?.uanNumber || null,
      });

      const compData = compRes?.ok ? await compRes.json() : null;
      const wsData = wsRes?.ok ? await wsRes.json() : null;
      const cs = compData?.data || compData || {};
      const ws = wsData?.data || wsData || {};
      setCompanySettings({
        companyName: cs.companyName || cs.legalName || cs.tenant?.name || ws.companyName || '',
        address: cs.address || '',
        email: cs.email || '',
        website: cs.website || '',
        gstin: cs.gstin || '',
        llpin: cs.llpin || '',
        logoUrl: ws.logoUrl || cs.logoUrl || '',
        stampUrl: ws.stampUrl || cs.stampUrl || '',
        signatureUrl: ws.digitalSignatureUrl || cs.signatureUrl || '',
        signatoryName: ws.signatoryName || cs.signatoryName || '',
        signatoryTitle: ws.signatoryTitle || cs.signatoryTitle || '',
      });

      const queryUrl = user?.employeeRecordId
        ? `/api/payroll?limit=100&employeeId=${user.employeeRecordId}`
        : '/api/payroll?limit=100';

      const payrollRes = await fetch(queryUrl, { headers });
      if (!payrollRes.ok) throw new Error('Failed to load salary slips');
      const payrollJson = await payrollRes.json();
      const rows = Array.isArray(payrollJson) ? payrollJson : payrollJson?.data || [];
      setPayrolls(rows);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Unable to load salary records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSalaryData();
  }, [loadSalaryData]);

  const captureCorporatePdf = useCallback(async (record: PayrollRecord, elementId: string) => {
    setDownloadingId(record.id);
    try {
      const printEl = document.getElementById(elementId);
      if (!printEl) throw new Error('Payslip preview element not ready');

      const html2canvas = (await import('html2canvas')).default;
      const { jsPDF } = await import('jspdf');

      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = 1;
      colorCanvas.height = 1;
      const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true });

      const normalizeCssColor = (val: string): string => {
        if (!val || !/(lab|lch|oklab|oklch)\(/i.test(val)) return val;
        return val.replace(/(?:ok)?l(?:ab|ch)\([^)]+\)/gi, (match) => {
          if (!colorCtx) return 'rgb(23, 32, 51)';
          colorCtx.clearRect(0, 0, 1, 1);
          colorCtx.fillStyle = '#000000';
          colorCtx.fillStyle = match;
          colorCtx.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = colorCtx.getImageData(0, 0, 1, 1).data;
          return a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
        });
      };

      // Pre-convert all external <img> sources to base64 data URIs so html2canvas never taints the canvas
      const imgDataMap = new Map<string, string>();
      const imgEls = Array.from(printEl.querySelectorAll('img')) as HTMLImageElement[];
      await Promise.all(
        imgEls.map(async (img) => {
          const src = img.getAttribute('src') || img.src || '';
          if (!src || src.startsWith('data:') || imgDataMap.has(src)) return;
          try {
            const res = await fetch(src, { mode: 'cors' });
            if (!res.ok) throw new Error('fetch failed');
            const blob = await res.blob();
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result || ''));
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
            if (dataUrl) imgDataMap.set(src, dataUrl);
          } catch {
            imgDataMap.set(src, '');
          }
        })
      );

      const canvas = await html2canvas(printEl, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: 1200,
        onclone: (clonedDoc) => {
          const clonedRoot = clonedDoc.getElementById(elementId);
          if (!clonedRoot) return;

          // Replace external img srcs with safe base64 data URLs (or remove if CORS blocked)
          clonedRoot.querySelectorAll('img').forEach((clonedImg) => {
            const src = clonedImg.getAttribute('src') || '';
            if (src && !src.startsWith('data:')) {
              const safeDataUrl = imgDataMap.get(src);
              if (safeDataUrl) {
                clonedImg.setAttribute('src', safeDataUrl);
              } else {
                clonedImg.remove();
              }
            }
          });

          // Inline all computed styles with lab()/oklch() converted to rgb()/rgba()
          const origNodes = [printEl, ...Array.from(printEl.querySelectorAll('*'))] as HTMLElement[];
          const cloneNodes = [clonedRoot, ...Array.from(clonedRoot.querySelectorAll('*'))] as HTMLElement[];
          for (let i = 0; i < origNodes.length && i < cloneNodes.length; i++) {
            const orig = origNodes[i];
            const clone = cloneNodes[i];
            if (!orig || !clone || !clone.style) continue;
            const cs = window.getComputedStyle(orig);
            for (let j = 0; j < cs.length; j++) {
              const prop = cs[j];
              const rawVal = cs.getPropertyValue(prop);
              if (rawVal) {
                clone.style.setProperty(prop, normalizeCssColor(rawVal));
              }
            }
          }

          // Strip Tailwind v4 stylesheets from clonedDoc so html2canvas never parses raw lab()/oklch() rules
          clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((el) => el.remove());
        },
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.98);
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = 210;
      const pageHeight = 297;
      const imgHeight = (canvas.height * pageWidth) / canvas.width;
      pdf.addImage(imgData, 'JPEG', 0, 0, pageWidth, Math.min(pageHeight, imgHeight));
      pdf.save(`Payslip_${record.month}_${record.year}.pdf`);
      toast.success(`Downloaded Payslip_${record.month}_${record.year}.pdf`);
    } catch (err: any) {
      console.error(err);
      toast.error(err?.message || 'Failed to generate payslip PDF');
    } finally {
      setDownloadingId(null);
      setPendingDownloadSlip(null);
    }
  }, []);

  // When downloading directly from table row, render off-screen #hiddenSalaryReceipt briefly & capture
  useEffect(() => {
    if (!pendingDownloadSlip) return;
    const timer = setTimeout(() => {
      captureCorporatePdf(pendingDownloadSlip, 'hiddenSalaryReceipt');
    }, 150);
    return () => clearTimeout(timer);
  }, [pendingDownloadSlip, captureCorporatePdf]);

  const availableYears = useMemo(() => {
    return Array.from(new Set(payrolls.map((p) => String(p.year)))).sort((a, b) => Number(b) - Number(a));
  }, [payrolls]);

  const filteredPayrolls = useMemo(() => {
    return payrolls.filter((p) => {
      if (yearFilter !== 'all' && String(p.year) !== yearFilter) return false;
      if (statusFilter !== 'all' && String(p.status).toLowerCase() !== statusFilter) return false;
      return true;
    });
  }, [payrolls, yearFilter, statusFilter]);

  const totalCount = filteredPayrolls.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedPayrolls = filteredPayrolls.slice(startIdx, startIdx + pageSize);

  const currentYear = String(new Date().getFullYear());
  const ytdPaid = useMemo(() => {
    const targetYear = yearFilter !== 'all' ? yearFilter : currentYear;
    return payrolls
      .filter((p) => String(p.year) === targetYear && ['paid', 'approved'].includes(String(p.status).toLowerCase()))
      .reduce((sum, p) => sum + Number(p.netSalary || 0), 0);
  }, [payrolls, yearFilter, currentYear]);

  const latestSlip = payrolls[0] || null;

  const employeeReceiptInfo = useMemo(
    () => ({
      name: `${profile?.firstName || ''} ${profile?.lastName || ''}`.trim() || 'Employee',
      employeeCode: profile?.employeeId || '—',
      designation: profile?.designation || '—',
      department: profile?.department || '—',
      employmentType: profile?.employmentType || 'Full Time',
      joiningDate: profile?.dateOfJoining || null,
      pan: profile?.panNumber || null,
      uan: profile?.uanNumber || null,
      bankName: profile?.bankName || null,
      bankAccount: profile?.bankAccountNumber || null,
      ifsc: profile?.ifscCode || null,
    }),
    [profile]
  );

  if (loading) {
    return <ContentSkeleton />;
  }

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-gradient-to-br from-slate-900 via-slate-800 to-zinc-950 p-6 rounded-2xl border border-slate-800 text-white">
        <div>
          <p className="text-xs text-slate-400 font-semibold mb-1">
            Employee Portal / <span className="text-[#f87941]">My Salary &amp; Payslips</span>
          </p>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Wallet className="h-6 w-6 text-[#f87941]" />
            My Salary &amp; Payslips
          </h1>
          <p className="text-xs md:text-sm text-slate-300 mt-1">
            Review your monthly salary breakdowns, YTD earnings, and download official corporate PDF payslips.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {latestSlip && (
            <Button
              size="sm"
              className="bg-[#f87941] hover:bg-[#e06634] text-white font-semibold gap-1.5"
              disabled={downloadingId === latestSlip.id}
              onClick={() => setPendingDownloadSlip(latestSlip)}
            >
              <Download className="h-4 w-4" />
              Latest Payslip ({latestSlip.month} {latestSlip.year})
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={loadSalaryData}
            className="bg-transparent text-white border-slate-700 hover:bg-slate-800 gap-1.5"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Compensation Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <IndianRupee className="h-3.5 w-3.5" /> Monthly Base Salary
            </CardDescription>
            <CardTitle className="text-2xl font-bold">
              {profile?.salary ? formatINR(profile.salary) : '—'}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5" /> Annual CTC
            </CardDescription>
            <CardTitle className="text-2xl font-bold">
              {profile?.ctc ? formatINR(profile.ctc) : '—'}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-emerald-600">
              <Calendar className="h-3.5 w-3.5" />
              {yearFilter !== 'all' ? `${yearFilter} Net Earnings` : `${currentYear} YTD Net`}
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-emerald-600">{formatINR(ytdPaid)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5" /> Salary Bank Account
            </CardDescription>
            <CardTitle className="text-base font-bold truncate">
              {profile?.bankName || 'Not registered'}
            </CardTitle>
            <p className="text-xs font-mono text-muted-foreground">
              {profile?.bankAccountNumber
                ? `XXXXXX${profile.bankAccountNumber.trim().slice(-4)}`
                : '—'}
              {profile?.uanNumber ? ` • UAN: ${profile.uanNumber}` : ''}
            </p>
          </CardHeader>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <FileText className="h-4 w-4 text-primary" />
            Monthly Salary Slips ({totalCount})
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              className="h-9 rounded-md border bg-background px-3 text-sm"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border bg-background px-3 text-sm"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Monthly Payslips Table */}
      <Card className="overflow-hidden">
        {totalCount === 0 ? (
          <CardContent className="py-14 text-center text-muted-foreground">
            No salary slips found for the selected filters.
          </CardContent>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left font-semibold px-4 py-3">Month / Year</th>
                    <th className="text-left font-semibold px-4 py-3">Attendance</th>
                    <th className="text-right font-semibold px-4 py-3">Base Salary</th>
                    <th className="text-right font-semibold px-4 py-3">Bonuses</th>
                    <th className="text-right font-semibold px-4 py-3">Deductions</th>
                    <th className="text-right font-semibold px-4 py-3">Net Pay</th>
                    <th className="text-left font-semibold px-4 py-3">Status</th>
                    <th className="text-right font-semibold px-4 py-3">Payslip</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pagedPayrolls.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-semibold whitespace-nowrap">
                        <div>{row.month} {row.year}</div>
                        {row.paidAt && (
                          <div className="text-xs font-normal text-muted-foreground">
                            Paid: {new Date(row.paidAt).toLocaleDateString('en-GB')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                        <div>{row.presentDays}/{row.totalWorkingDays || 0} days present</div>
                        {(row.leaveDays > 0 || row.absentDays > 0) && (
                          <div>{row.leaveDays} leave • {row.absentDays} absent</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        {formatINR(row.baseSalary)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-600 whitespace-nowrap">
                        +{formatINR(row.bonuses)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-destructive whitespace-nowrap">
                        -{formatINR(row.deductions)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold whitespace-nowrap">
                        {formatINR(row.netSalary)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatStatusBadge(row.status)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1"
                            onClick={() => setPreviewSlip(row)}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            View
                          </Button>
                          <Button
                            size="sm"
                            className="h-8 bg-[#f87941] hover:bg-[#e06634] text-white gap-1"
                            disabled={downloadingId === row.id}
                            onClick={() => setPendingDownloadSlip(row)}
                          >
                            {downloadingId === row.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20 text-xs text-muted-foreground">
              <div>
                Showing <strong>{startIdx + 1}</strong>–<strong>{Math.min(startIdx + pageSize, totalCount)}</strong> of{' '}
                <strong>{totalCount}</strong> salary slips
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span>Rows:</span>
                  <select
                    className="h-8 rounded-md border bg-background px-2 text-xs text-foreground"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                  >
                    <option value={6}>6</option>
                    <option value={12}>12</option>
                    <option value={24}>24</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <span className="px-2">
                    Page <strong>{safePage}</strong> of <strong>{totalPages}</strong>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* VIEW CORPORATE RECEIPT MODAL */}
      <Dialog open={Boolean(previewSlip)} onOpenChange={(o) => !o && setPreviewSlip(null)}>
        <DialogContent className="w-[95vw] max-w-5xl sm:max-w-5xl max-h-[92vh] overflow-y-auto">
          {previewSlip && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Salary Slip — {previewSlip.month} {previewSlip.year}
                </DialogTitle>
              </DialogHeader>
              <div className="overflow-x-auto py-2">
                <SalarySlipPreview
                  id="modalSalaryReceipt"
                  company={companySettings}
                  employee={employeeReceiptInfo}
                  payroll={{
                    id: previewSlip.id,
                    month: previewSlip.month,
                    year: previewSlip.year,
                    baseSalary: Number(previewSlip.baseSalary || 0),
                    presentDays: previewSlip.presentDays,
                    absentDays: previewSlip.absentDays,
                    leaveDays: previewSlip.leaveDays,
                    totalWorkingDays: previewSlip.totalWorkingDays,
                    deductions: Number(previewSlip.deductions || 0),
                    bonuses: Number(previewSlip.bonuses || 0),
                    netSalary: Number(previewSlip.netSalary || 0),
                    paidAt: previewSlip.paidAt,
                    generatedAt: previewSlip.generatedAt,
                    notes: previewSlip.notes,
                  }}
                />
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" className="gap-1.5" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" /> Print
                </Button>
                <Button
                  className="bg-[#f87941] hover:bg-[#e06634] text-white gap-1.5"
                  disabled={downloadingId === previewSlip.id}
                  onClick={() => captureCorporatePdf(previewSlip, 'modalSalaryReceipt')}
                >
                  <Download className="h-4 w-4" />
                  {downloadingId === previewSlip.id ? 'Generating PDF...' : 'Download PDF'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Off-screen renderer for 1-click PDF downloads from the table */}
      {pendingDownloadSlip && (
        <div style={{ position: 'fixed', left: '-9999px', top: 0, pointerEvents: 'none', background: '#ffffff' }}>
          <SalarySlipPreview
            id="hiddenSalaryReceipt"
            company={companySettings}
            employee={employeeReceiptInfo}
            payroll={{
              id: pendingDownloadSlip.id,
              month: pendingDownloadSlip.month,
              year: pendingDownloadSlip.year,
              baseSalary: Number(pendingDownloadSlip.baseSalary || 0),
              presentDays: pendingDownloadSlip.presentDays,
              absentDays: pendingDownloadSlip.absentDays,
              leaveDays: pendingDownloadSlip.leaveDays,
              totalWorkingDays: pendingDownloadSlip.totalWorkingDays,
              deductions: Number(pendingDownloadSlip.deductions || 0),
              bonuses: Number(pendingDownloadSlip.bonuses || 0),
              netSalary: Number(pendingDownloadSlip.netSalary || 0),
              paidAt: pendingDownloadSlip.paidAt,
              generatedAt: pendingDownloadSlip.generatedAt,
              notes: pendingDownloadSlip.notes,
            }}
          />
        </div>
      )}
    </div>
  );
}
