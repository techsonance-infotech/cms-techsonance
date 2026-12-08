'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  FileText,
  History,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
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

interface DocumentCategory {
  id: number;
  name: string;
  description?: string | null;
  is_required: boolean;
  is_active?: boolean;
}

interface VersionEntry {
  version: number;
  fileUrl: string;
  documentName?: string;
  verificationStatus?: string;
  rejectionReason?: string | null;
  archivedAt?: string;
}

interface EmployeeDocument {
  id: number;
  employee_id: number;
  category_id: number | null;
  document_name: string;
  file_url: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  rejection_reason?: string | null;
  expiry_date?: string | null;
  created_at?: string;
  uploaded_at?: string;
  is_legal_hold?: boolean;
  integrity_verified?: boolean;
  version?: number;
  current_version?: number;
  version_history?: VersionEntry[];
  document_categories?: { name: string };
}

interface EmployeeRow {
  id: number;
  firstName: string;
  lastName: string;
  department?: string;
  email?: string;
}

const ADMIN_ROLES = new Set([
  'admin',
  'super_admin',
  'superadmin',
  'owner',
  'ceo',
  'cto',
  'business_owner',
  'hr_manager',
  'project_manager',
]);

function getAuthHeaders(): Record<string, string> {
  const token = getStoredSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function formatDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatSlashDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function DocumentVaultPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [categories, setCategories] = useState<DocumentCategory[]>([]);
  const [documents, setDocuments] = useState<EmployeeDocument[]>([]);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);

  // Admin tabs, filters & pagination
  const [activeTab, setActiveTab] = useState<'library' | 'requirements' | 'compliance'>('library');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [docsPage, setDocsPage] = useState(1);
  const [docsPageSize, setDocsPageSize] = useState(10);
  const [compliancePage, setCompliancePage] = useState(1);
  const [compliancePageSize, setCompliancePageSize] = useState(10);

  // Upload / Re-upload modal state (used by Employee card Upload/Re-upload & Admin Upload)
  const [uploadModal, setUploadModal] = useState<{
    mode: 'upload' | 'reupload';
    category?: DocumentCategory;
    existingDoc?: EmployeeDocument;
  } | null>(null);
  const [uploadEmployeeId, setUploadEmployeeId] = useState<string>('');
  const [uploadCategoryId, setUploadCategoryId] = useState<string>('');
  const [uploadDocName, setUploadDocName] = useState('');
  const [uploadExpiry, setUploadExpiry] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Reject modal
  const [rejectDoc, setRejectDoc] = useState<EmployeeDocument | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Share modal
  const [shareDoc, setShareDoc] = useState<EmployeeDocument | null>(null);
  const [shareHours, setShareHours] = useState(24);
  const [generatedShareUrl, setGeneratedShareUrl] = useState('');

  // Version history modal
  const [historyDoc, setHistoryDoc] = useState<EmployeeDocument | null>(null);

  // Admin custom requirement form
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatRequired, setNewCatRequired] = useState(true);

  const loadVaultData = useCallback(async () => {
    setLoading(true);
    try {
      const storedUser = getStoredUser();
      const headers = getAuthHeaders();
      const meRes = await fetch('/api/auth/me', { headers }).catch(() => null);
      const meJson = meRes?.ok ? await meRes.json() : null;
      const resolvedUser = meJson?.user || meJson || storedUser;
      const role = String(resolvedUser?.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
      const admin = ADMIN_ROLES.has(role);
      setIsAdmin(admin);

      const [catsRes, docsRes, empsRes] = await Promise.all([
        fetch('/api/documents/categories', { headers }),
        fetch('/api/documents', { headers }),
        admin ? fetch('/api/employees?limit=500', { headers }).catch(() => null) : Promise.resolve(null),
      ]);

      if (catsRes.ok) {
        const catData = await catsRes.json();
        setCategories(Array.isArray(catData) ? catData : []);
      }
      if (docsRes.ok) {
        const docData = await docsRes.json();
        setDocuments(Array.isArray(docData) ? docData : []);
      }
      if (empsRes?.ok) {
        const empJson = await empsRes.json();
        const rows = Array.isArray(empJson) ? empJson : empJson.data || [];
        setEmployees(
          rows.map((e: any) => ({
            id: Number(e.id),
            firstName: e.first_name || e.firstName || '',
            lastName: e.last_name || e.lastName || '',
            department: e.department || '',
            email: e.email || '',
          }))
        );
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to load Document Vault');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVaultData();
  }, [loadVaultData]);

  const handleViewFile = async (fileUrl: string) => {
    if (!fileUrl) return;
    if (!fileUrl.startsWith('/api/upload')) {
      window.open(fileUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      const inlineUrl = fileUrl.includes('?') ? `${fileUrl}&inline=1` : `${fileUrl}?inline=1`;
      const res = await fetch(inlineUrl, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Unable to preview file');
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to open file');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadModal) return;
    if (!uploadFile) return toast.error('Please select a file to upload');
    if (uploadFile.size > 5 * 1024 * 1024) {
      return toast.error('File size exceeds the 5 MB limit');
    }

    const catId = uploadModal.category?.id || Number(uploadCategoryId);
    if (!catId && uploadModal.mode === 'upload') {
      return toast.error('Document category is required');
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('kind', 'employee_document');

      const uploadRes = await fetch('/api/upload', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: formData,
      });
      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok) {
        throw new Error(uploadJson?.error?.message || uploadJson?.message || 'File upload failed');
      }
      const storedUrl = uploadJson?.data?.url || uploadJson?.url;
      if (!storedUrl) throw new Error('Upload succeeded without a file URL');

      if (uploadModal.mode === 'reupload' && uploadModal.existingDoc) {
        const res = await fetch('/api/documents', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            id: uploadModal.existingDoc.id,
            fileUrl: storedUrl,
            documentName: uploadDocName.trim() || uploadModal.existingDoc.document_name,
            categoryId: catId || uploadModal.existingDoc.category_id,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message || 'Re-upload failed');
        toast.success('Document re-uploaded and submitted for HR verification');
      } else {
        const payload: Record<string, any> = {
          categoryId: catId,
          documentName: uploadDocName.trim() || uploadModal.category?.name || uploadFile.name,
          fileUrl: storedUrl,
          expiryDate: uploadExpiry || null,
        };
        if (isAdmin && uploadEmployeeId) {
          payload.employeeId = Number(uploadEmployeeId);
        }
        const res = await fetch('/api/documents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message || 'Failed to save document record');
        toast.success('Document uploaded and submitted for HR verification');
      }

      setUploadModal(null);
      setUploadFile(null);
      setUploadDocName('');
      setUploadExpiry('');
      await loadVaultData();
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (docId: number, status: 'verified' | 'rejected', reason?: string) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/documents/verify', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          id: docId,
          verificationStatus: status,
          rejectionReason: reason || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Verification update failed');
      toast.success(status === 'verified' ? 'Document verified' : 'Document rejected');
      setRejectDoc(null);
      setRejectionReason('');
      await loadVaultData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update verification');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLegalHold = async (doc: EmployeeDocument) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/documents/legal-hold', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ documentId: doc.id, isLegalHold: !doc.is_legal_hold }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to update Legal Hold');
      toast.success(!doc.is_legal_hold ? 'Legal Hold enabled' : 'Legal Hold released');
      await loadVaultData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update Legal Hold');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateShareLink = async () => {
    if (!shareDoc) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/documents/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ documentId: shareDoc.id, expiresInHours: shareHours }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to generate share link');
      setGeneratedShareUrl(json.signedUrl);
      toast.success(`Secure link generated (valid ${shareHours}h)`);
    } catch (err: any) {
      toast.error(err?.message || 'Share link generation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRollbackVersion = async (docId: number, version: number) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/documents/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ documentId: docId, version }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Rollback failed');
      toast.success(json.message || 'Version restored');
      setHistoryDoc(null);
      await loadVaultData();
    } catch (err: any) {
      toast.error(err?.message || 'Rollback failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDocument = async (doc: EmployeeDocument) => {
    if (doc.is_legal_hold) {
      toast.error('This document is under Legal Hold and cannot be deleted.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/documents?id=${doc.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to delete document');
      toast.success('Document deleted');
      await loadVaultData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete document');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return toast.error('Document type name is required');
    setSubmitting(true);
    try {
      const res = await fetch('/api/documents/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          name: newCatName.trim(),
          description: newCatDesc.trim() || null,
          isRequired: newCatRequired,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to add document requirement');
      toast.success(`Added "${newCatName.trim()}" (${newCatRequired ? 'Mandatory' : 'Optional'})`);
      setNewCatName('');
      setNewCatDesc('');
      setNewCatRequired(true);
      await loadVaultData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add requirement');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCategoryRequired = async (cat: DocumentCategory) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/documents/categories', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ id: cat.id, isRequired: !cat.is_required }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to update requirement');
      toast.success(`"${cat.name}" marked as ${!cat.is_required ? 'Mandatory' : 'Optional'}`);
      await loadVaultData();
    } catch (err: any) {
      toast.error(err?.message || 'Update failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCategory = async (cat: DocumentCategory) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/documents/categories?id=${cat.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Cannot delete category');
      toast.success(`Removed "${cat.name}"`);
      await loadVaultData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete category');
    } finally {
      setSubmitting(false);
    }
  };

  // Employee checklist: merge all active categories with employee's uploaded documents
  const employeeChecklist = useMemo(() => {
    return categories.map((cat) => {
      const catNameLower = cat.name.trim().toLowerCase();
      const matched =
        documents.find(
          (d) =>
            Number(d.category_id) === Number(cat.id) ||
            (!d.category_id && (d.document_name || '').trim().toLowerCase() === catNameLower)
        ) || null;
      return { category: cat, document: matched };
    });
  }, [categories, documents]);

  const uncategorizedDocs = useMemo(() => {
    const matchedIds = new Set(
      employeeChecklist.map((item) => item.document?.id).filter((id): id is number => Boolean(id))
    );
    return documents.filter((d) => !matchedIds.has(d.id));
  }, [employeeChecklist, documents]);

  const employeeMap = useMemo(() => {
    const map = new Map<number, EmployeeRow>();
    employees.forEach((e) => map.set(Number(e.id), e));
    return map;
  }, [employees]);

  const filteredAdminDocs = useMemo(() => {
    return documents.filter((d) => {
      if (statusFilter !== 'all' && d.verification_status !== statusFilter) return false;
      if (employeeFilter !== 'all' && String(d.employee_id) !== employeeFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const emp = employeeMap.get(Number(d.employee_id));
      const empName = emp ? `${emp.firstName} ${emp.lastName}`.toLowerCase() : '';
      return (
        (d.document_name || '').toLowerCase().includes(q) ||
        (d.document_categories?.name || '').toLowerCase().includes(q) ||
        empName.includes(q)
      );
    });
  }, [documents, statusFilter, employeeFilter, searchQuery, employeeMap]);

  const complianceRows = useMemo(() => {
    const mandatoryCats = categories.filter((c) => c.is_required);
    return employees.map((emp) => {
      const empDocs = documents.filter((d) => Number(d.employee_id) === Number(emp.id));
      const verifiedMandatory = mandatoryCats.filter((cat) =>
        empDocs.some((d) => Number(d.category_id) === Number(cat.id) && d.verification_status === 'verified')
      );
      const missingMandatory = mandatoryCats.filter(
        (cat) => !empDocs.some((d) => Number(d.category_id) === Number(cat.id))
      );
      const pendingCount = empDocs.filter((d) => d.verification_status === 'pending').length;
      const rejectedCount = empDocs.filter((d) => d.verification_status === 'rejected').length;
      return {
        employee: emp,
        verifiedMandatoryCount: verifiedMandatory.length,
        totalMandatoryCount: mandatoryCats.length,
        missingMandatory,
        pendingCount,
        rejectedCount,
      };
    });
  }, [employees, documents, categories]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading Document Vault...
      </div>
    );
  }

  // ============================================================================
  // EMPLOYEE PORTAL VIEW (!isAdmin)
  // ============================================================================
  if (!isAdmin) {
    const mandatoryItems = employeeChecklist.filter((i) => i.category.is_required);
    const verifiedMandatoryCount = mandatoryItems.filter(
      (i) => i.document?.verification_status === 'verified'
    ).length;
    const missingMandatoryCount = mandatoryItems.filter((i) => !i.document).length;
    const rejectedCount = documents.filter((d) => d.verification_status === 'rejected').length;
    const pendingCount = documents.filter((d) => d.verification_status === 'pending').length;

    return (
      <div className="p-6 space-y-6 max-w-6xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-gradient-to-br from-slate-900 via-slate-800 to-zinc-950 p-6 rounded-2xl border border-slate-800 text-white">
          <div>
            <p className="text-xs text-slate-400 font-semibold mb-1">
              Employee Portal / <span className="text-[#f87941]">My Document Vault</span>
            </p>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <FileText className="h-6 w-6 text-[#f87941]" />
              My Document Checklist &amp; Verification
            </h1>
            <p className="text-xs md:text-sm text-slate-300 mt-1">
              Upload any missing mandatory or optional documents required by HR, track verification status, and re-upload rejected files.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={loadVaultData} className="bg-transparent text-white border-slate-700 hover:bg-slate-800 gap-1.5">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>

        {(rejectedCount > 0 || missingMandatoryCount > 0) && (
          <Card className="border-amber-300 bg-amber-50/60 dark:bg-amber-950/20">
            <CardContent className="py-3.5 flex items-start gap-3 text-sm">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                {rejectedCount > 0 && (
                  <p className="font-medium text-destructive">
                    {rejectedCount} document{rejectedCount > 1 ? 's were' : ' was'} rejected by HR — click Re-upload on the rejected card below.
                  </p>
                )}
                {missingMandatoryCount > 0 && (
                  <p className="text-amber-900 dark:text-amber-200">
                    {missingMandatoryCount} mandatory document{missingMandatoryCount > 1 ? 's are' : ' is'} still pending upload.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* KPI Cards */}
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Mandatory Verified</CardDescription>
              <CardTitle className="text-2xl text-emerald-600">
                {verifiedMandatoryCount} / {mandatoryItems.length}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Pending HR Review</CardDescription>
              <CardTitle className="text-2xl">{pendingCount}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Missing Mandatory</CardDescription>
              <CardTitle className="text-2xl text-amber-600">{missingMandatoryCount}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Rejected (Action Needed)</CardDescription>
              <CardTitle className="text-2xl text-destructive">{rejectedCount}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        {/* Guided Document Checklist + All Uploaded Documents (2-column card layout) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            ...employeeChecklist.map((item) => ({
              key: `cat-${item.category.id}`,
              category: item.category,
              document: item.document,
              showRequirementBadge: true,
            })),
            ...uncategorizedDocs.map((doc) => ({
              key: `doc-${doc.id}`,
              category: {
                id: doc.category_id || 0,
                name: doc.document_categories?.name || doc.document_name || 'Document',
                description: null,
                is_required: false,
              } as DocumentCategory,
              document: doc,
              showRequirementBadge: false,
            })),
          ].map(({ key, category, document: doc, showRequirementBadge }) => {
            const status = doc?.verification_status || 'missing';
            const versionNum = doc?.current_version || doc?.version || 1;
            return (
              <Card
                key={key}
                className={`rounded-2xl shadow-sm flex flex-col justify-between transition-all ${
                  status === 'rejected'
                    ? 'border-rose-400 ring-1 ring-rose-400/20'
                    : 'border-slate-200 dark:border-zinc-800'
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2 min-w-0">
                      <CardTitle className="text-base font-bold flex items-center gap-2">
                        <FileText
                          className={`h-4 w-4 shrink-0 ${
                            status === 'rejected' ? 'text-rose-500' : 'text-[#f87941]'
                          }`}
                        />
                        <span className="truncate">{doc?.document_name || category.name}</span>
                      </CardTitle>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                          {category.name}
                        </span>
                        {showRequirementBadge && (
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                              category.is_required
                                ? 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-slate-400'
                            }`}
                          >
                            {category.is_required ? 'Mandatory' : 'Optional'}
                          </span>
                        )}
                        {doc && (
                          <span className="inline-flex items-center rounded-md bg-purple-100 dark:bg-purple-950/50 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:text-purple-300">
                            v{versionNum}
                          </span>
                        )}
                      </div>
                    </div>

                    {status === 'verified' && (
                      <span className="shrink-0 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        VERIFIED
                      </span>
                    )}
                    {status === 'rejected' && (
                      <span className="shrink-0 inline-flex items-center rounded-full border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-300">
                        REJECTED
                      </span>
                    )}
                    {status === 'pending' && (
                      <span className="shrink-0 inline-flex items-center rounded-full border border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        PENDING
                      </span>
                    )}
                    {status === 'missing' && (
                      <span className="shrink-0 inline-flex items-center rounded-full border border-slate-200 bg-slate-50 dark:bg-zinc-900 dark:border-zinc-700 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        NOT UPLOADED
                      </span>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4 pt-1">
                  {doc?.verification_status === 'rejected' && doc.rejection_reason && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 dark:bg-rose-950/30 dark:border-rose-900 p-3.5 text-xs text-rose-700 dark:text-rose-300 space-y-1">
                      <p className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Rejection Feedback from HR:
                      </p>
                      <p className="pl-5">{doc.rejection_reason}</p>
                    </div>
                  )}

                  <p className="text-xs text-muted-foreground">
                    {doc
                      ? `Submitted: ${formatSlashDate(doc.created_at || doc.uploaded_at)}`
                      : category.description ||
                        (category.is_required
                          ? 'Required for onboarding verification.'
                          : 'Optional supporting document (upload if applicable).')}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t">
                    <div>
                      {doc?.file_url ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-xl gap-1.5 font-medium"
                          onClick={() => handleViewFile(doc.file_url)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          View File
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">No file uploaded</span>
                      )}
                    </div>

                    <div>
                      {!doc && (
                        <Button
                          size="sm"
                          className="rounded-xl bg-[#f87941] hover:bg-[#e06634] text-white font-semibold gap-1.5 shadow-sm"
                          onClick={() => {
                            setUploadDocName(category.name);
                            setUploadCategoryId(String(category.id));
                            setUploadModal({ mode: 'upload', category });
                          }}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Upload Document
                        </Button>
                      )}

                      {doc && doc.verification_status === 'rejected' && (
                        <Button
                          size="sm"
                          className="rounded-xl bg-[#f87941] hover:bg-[#e06634] text-white font-semibold gap-1.5 shadow-sm"
                          onClick={() => {
                            setUploadDocName(doc.document_name || category.name);
                            setUploadCategoryId(String(category.id));
                            setUploadModal({ mode: 'reupload', category, existingDoc: doc });
                          }}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Re-upload Document
                        </Button>
                      )}

                      {doc && doc.verification_status === 'pending' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="rounded-xl gap-1.5 text-slate-600 dark:text-slate-300"
                          onClick={() => {
                            setUploadDocName(doc.document_name || category.name);
                            setUploadCategoryId(String(category.id));
                            setUploadModal({ mode: 'reupload', category, existingDoc: doc });
                          }}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Update File
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Employee Upload / Re-upload Dialog */}
        <Dialog open={Boolean(uploadModal)} onOpenChange={(o) => !o && setUploadModal(null)}>
          <DialogContent>
            {uploadModal && (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {uploadModal.mode === 'reupload' ? 'Re-upload Document' : `Upload ${uploadModal.category?.name}`}
                  </DialogTitle>
                  <DialogDescription>
                    {uploadModal.category?.description || 'Upload a clear PDF or image (JPG/PNG/WebP).'}
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleUploadSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Select File <span className="text-red-500">*</span></Label>
                    <Input
                      type="file"
                      accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      required
                    />
                    <p className="text-xs text-muted-foreground">
                      Max file size: <strong>5 MB</strong> • Accepted: PDF, DOCX, JPG, PNG, WEBP
                    </p>
                  </div>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setUploadModal(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={submitting}>
                      {submitting ? 'Uploading...' : 'Submit for Verification'}
                    </Button>
                  </DialogFooter>
                </form>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // ============================================================================
  // ADMIN / HR PORTAL VIEW (isAdmin)
  // ============================================================================
  const pendingCount = documents.filter((d) => d.verification_status === 'pending').length;
  const verifiedCount = documents.filter((d) => d.verification_status === 'verified').length;
  const rejectedCount = documents.filter((d) => d.verification_status === 'rejected').length;

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            Document Vault &amp; Verification
          </h1>
          <p className="text-sm text-muted-foreground">
            Verify employee onboarding files, configure mandatory/optional custom documents, share signed links, and track compliance.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={loadVaultData} className="gap-1.5">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => {
              setUploadCategoryId(categories[0] ? String(categories[0].id) : '');
              setUploadEmployeeId(employees[0] ? String(employees[0].id) : '');
              setUploadDocName('');
              setUploadModal({ mode: 'upload' });
            }}
          >
            <Plus className="h-4 w-4" />
            Upload for Employee
          </Button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Uploaded Files</CardDescription>
            <CardTitle className="text-2xl">{documents.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-amber-600">Pending Verification</CardDescription>
            <CardTitle className="text-2xl">{pendingCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-emerald-600">Verified</CardDescription>
            <CardTitle className="text-2xl">{verifiedCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-destructive">Rejected</CardDescription>
            <CardTitle className="text-2xl">{rejectedCount}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* 3 Functional Admin Tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          size="sm"
          variant={activeTab === 'library' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('library')}
          className="gap-1.5"
        >
          <FileText className="h-4 w-4" />
          Verification Queue &amp; Library
          {pendingCount > 0 && (
            <Badge variant="destructive" className="ml-1">
              {pendingCount}
            </Badge>
          )}
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'requirements' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('requirements')}
          className="gap-1.5"
        >
          <FileCheck2 className="h-4 w-4" />
          Document Requirements ({categories.length})
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'compliance' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('compliance')}
          className="gap-1.5"
        >
          <Users className="h-4 w-4" />
          Employee Compliance ({employees.length})
        </Button>
      </div>

          {/* TAB 1: VERIFICATION QUEUE & LIBRARY */}
      {activeTab === 'library' && (() => {
        const totalDocs = filteredAdminDocs.length;
        const totalPages = Math.max(1, Math.ceil(totalDocs / docsPageSize));
        const safePage = Math.min(docsPage, totalPages);
        const startIdx = (safePage - 1) * docsPageSize;
        const pagedDocs = filteredAdminDocs.slice(startIdx, startIdx + docsPageSize);

        return (
          <div className="space-y-4">
            <Card>
              <CardContent className="pt-6 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
                  <Input
                    placeholder="Search document title, category, or employee..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setDocsPage(1);
                    }}
                    className="pl-9"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                    value={employeeFilter}
                    onChange={(e) => {
                      setEmployeeFilter(e.target.value);
                      setDocsPage(1);
                    }}
                  >
                    <option value="all">All Employees</option>
                    {employees.map((e) => (
                      <option key={e.id} value={String(e.id)}>
                        {e.firstName} {e.lastName}
                      </option>
                    ))}
                  </select>
                  <select
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as any);
                      setDocsPage(1);
                    }}
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending Verification</option>
                    <option value="verified">Verified</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </CardContent>
            </Card>

            <Card className="overflow-hidden">
              {totalDocs === 0 ? (
                <CardContent className="py-12 text-center text-muted-foreground">
                  No employee documents match the current filters.
                </CardContent>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="text-left font-semibold px-4 py-3">Document</th>
                          <th className="text-left font-semibold px-4 py-3">Employee</th>
                          <th className="text-left font-semibold px-4 py-3">Category</th>
                          <th className="text-left font-semibold px-4 py-3">Status</th>
                          <th className="text-left font-semibold px-4 py-3">Submitted</th>
                          <th className="text-right font-semibold px-4 py-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {pagedDocs.map((doc) => {
                          const emp = employeeMap.get(Number(doc.employee_id));
                          const historyCount = Array.isArray(doc.version_history) ? doc.version_history.length : 0;
                          return (
                            <tr key={doc.id} className="hover:bg-muted/30 transition-colors">
                              <td className="px-4 py-3 align-top">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold">{doc.document_name}</span>
                                  <span className="inline-flex items-center rounded-md bg-purple-100 dark:bg-purple-950/50 px-1.5 py-0.5 text-[10px] font-bold text-purple-700 dark:text-purple-300">
                                    v{doc.current_version || doc.version || 1}
                                  </span>
                                  {doc.is_legal_hold && (
                                    <Badge variant="secondary" className="gap-1 text-[10px]">
                                      <Lock className="h-3 w-3" /> Legal Hold
                                    </Badge>
                                  )}
                                </div>
                                {doc.rejection_reason && (
                                  <p className="text-xs text-destructive mt-1">
                                    Reason: {doc.rejection_reason}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3 align-top whitespace-nowrap">
                                <div className="font-medium">
                                  {emp ? `${emp.firstName} ${emp.lastName}` : `#${doc.employee_id}`}
                                </div>
                                {emp?.department && (
                                  <div className="text-xs text-muted-foreground">{emp.department}</div>
                                )}
                              </td>
                              <td className="px-4 py-3 align-top whitespace-nowrap">
                                <Badge variant="outline">{doc.document_categories?.name || 'Document'}</Badge>
                              </td>
                              <td className="px-4 py-3 align-top whitespace-nowrap">
                                {doc.verification_status === 'verified' && (
                                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                                    VERIFIED
                                  </span>
                                )}
                                {doc.verification_status === 'rejected' && (
                                  <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-0.5 text-[10px] font-bold uppercase text-rose-600 dark:text-rose-300">
                                    REJECTED
                                  </span>
                                )}
                                {doc.verification_status === 'pending' && (
                                  <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                                    PENDING
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 align-top whitespace-nowrap text-xs text-muted-foreground">
                                {formatSlashDate(doc.created_at || doc.uploaded_at)}
                              </td>
                              <td className="px-4 py-3 align-top">
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1"
                                    onClick={() => handleViewFile(doc.file_url)}
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    View
                                  </Button>
                                  {doc.verification_status === 'pending' && (
                                    <>
                                      <Button
                                        size="sm"
                                        className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                                        disabled={submitting}
                                        onClick={() => handleVerify(doc.id, 'verified')}
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                        Verify
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="destructive"
                                        className="h-8 gap-1"
                                        disabled={submitting}
                                        onClick={() => setRejectDoc(doc)}
                                      >
                                        <X className="h-3.5 w-3.5" />
                                        Reject
                                      </Button>
                                    </>
                                  )}
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 px-2"
                                    title="Generate Secure Share Link"
                                    onClick={() => {
                                      setGeneratedShareUrl('');
                                      setShareDoc(doc);
                                    }}
                                  >
                                    <Share2 className="h-3.5 w-3.5" />
                                  </Button>
                                  {historyCount > 0 && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-8 px-2 gap-1"
                                      title="Version History"
                                      onClick={() => setHistoryDoc(doc)}
                                    >
                                      <History className="h-3.5 w-3.5" />
                                      <span className="text-xs">{historyCount + 1}</span>
                                    </Button>
                                  )}
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 px-2"
                                    title={doc.is_legal_hold ? 'Release Legal Hold' : 'Enable Legal Hold'}
                                    onClick={() => handleToggleLegalHold(doc)}
                                  >
                                    {doc.is_legal_hold ? (
                                      <Unlock className="h-3.5 w-3.5 text-amber-600" />
                                    ) : (
                                      <Lock className="h-3.5 w-3.5" />
                                    )}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 px-2 text-destructive"
                                    title="Delete Document"
                                    disabled={Boolean(doc.is_legal_hold) || submitting}
                                    onClick={() => handleDeleteDocument(doc)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Footer */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20 text-xs text-muted-foreground">
                    <div>
                      Showing <strong>{startIdx + 1}</strong>–<strong>{Math.min(startIdx + docsPageSize, totalDocs)}</strong> of{' '}
                      <strong>{totalDocs}</strong> documents
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        <span>Rows:</span>
                        <select
                          className="h-8 rounded-md border bg-background px-2 text-xs text-foreground"
                          value={docsPageSize}
                          onChange={(e) => {
                            setDocsPageSize(Number(e.target.value));
                            setDocsPage(1);
                          }}
                        >
                          <option value={10}>10</option>
                          <option value={25}>25</option>
                          <option value={50}>50</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          disabled={safePage <= 1}
                          onClick={() => setDocsPage((p) => Math.max(1, p - 1))}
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
                          onClick={() => setDocsPage((p) => Math.min(totalPages, p + 1))}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </Card>
          </div>
        );
      })()}

      {/* TAB 2: DOCUMENT REQUIREMENTS (CUSTOM DOCS + MANDATORY/OPTIONAL) */}
      {activeTab === 'requirements' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="text-base">Add Custom Document Requirement</CardTitle>
              <CardDescription>
                Add documents like Electricity Bill, Rent Agreement, or Police Verification. They will appear on every employee&apos;s portal.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddCategory} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Document Name <span className="text-red-500">*</span></Label>
                  <Input
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="e.g. Electricity Bill"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Instructions / Description</Label>
                  <Textarea
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="e.g. Latest 3 months utility bill for address proof"
                    rows={3}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newCatRequired}
                    onChange={(e) => setNewCatRequired(e.target.checked)}
                  />
                  Mandatory for all employees
                </label>
                <Button type="submit" disabled={submitting} className="w-full gap-1.5">
                  <Plus className="h-4 w-4" />
                  Add Requirement
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Configured Employee Document Requirements</CardTitle>
              <CardDescription>
                Toggle Mandatory vs Optional at any time. All active items appear as upload cards in the Employee Portal.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {categories.map((cat) => (
                <div key={cat.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border rounded-lg p-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{cat.name}</span>
                      <Badge variant={cat.is_required ? 'destructive' : 'secondary'}>
                        {cat.is_required ? 'Mandatory' : 'Optional'}
                      </Badge>
                    </div>
                    {cat.description && <p className="text-xs text-muted-foreground">{cat.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => handleToggleCategoryRequired(cat)}
                    >
                      Make {cat.is_required ? 'Optional' : 'Mandatory'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      disabled={submitting}
                      onClick={() => handleDeleteCategory(cat)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: EMPLOYEE COMPLIANCE OVERVIEW */}
      {activeTab === 'compliance' && (() => {
        const totalRows = complianceRows.length;
        const totalPages = Math.max(1, Math.ceil(totalRows / compliancePageSize));
        const safePage = Math.min(compliancePage, totalPages);
        const startIdx = (safePage - 1) * compliancePageSize;
        const pagedCompliance = complianceRows.slice(startIdx, startIdx + compliancePageSize);

        return (
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="text-base">Employee Document Completion Matrix</CardTitle>
              <CardDescription>
                Track which employees have missing mandatory documents (including skipped onboarding documents).
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto border-t">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left font-semibold px-4 py-3">Employee</th>
                    <th className="text-left font-semibold px-4 py-3">Department</th>
                    <th className="text-left font-semibold px-4 py-3">Mandatory Verified</th>
                    <th className="text-left font-semibold px-4 py-3">Review Queue</th>
                    <th className="text-left font-semibold px-4 py-3">Missing Mandatory Documents</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pagedCompliance.map((row) => (
                    <tr key={row.employee.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-medium whitespace-nowrap">
                        <div>{row.employee.firstName} {row.employee.lastName}</div>
                        {row.employee.email && (
                          <div className="text-xs text-muted-foreground font-normal">{row.employee.email}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {row.employee.department || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="outline">
                          {row.verifiedMandatoryCount} / {row.totalMandatoryCount} Verified
                        </Badge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {row.pendingCount > 0 && <Badge variant="secondary">{row.pendingCount} Pending</Badge>}
                          {row.rejectedCount > 0 && <Badge variant="destructive">{row.rejectedCount} Rejected</Badge>}
                          {row.pendingCount === 0 && row.rejectedCount === 0 && (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {row.missingMandatory.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {row.missingMandatory.map((m) => (
                              <Badge key={m.id} variant="outline" className="text-[11px] text-amber-700 border-amber-300">
                                {m.name}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-emerald-600">All mandatory submitted</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalRows > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20 text-xs text-muted-foreground">
                <div>
                  Showing <strong>{startIdx + 1}</strong>–<strong>{Math.min(startIdx + compliancePageSize, totalRows)}</strong> of{' '}
                  <strong>{totalRows}</strong> employees
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span>Rows:</span>
                    <select
                      className="h-8 rounded-md border bg-background px-2 text-xs text-foreground"
                      value={compliancePageSize}
                      onChange={(e) => {
                        setCompliancePageSize(Number(e.target.value));
                        setCompliancePage(1);
                      }}
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8"
                      disabled={safePage <= 1}
                      onClick={() => setCompliancePage((p) => Math.max(1, p - 1))}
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
                      onClick={() => setCompliancePage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </Card>
        );
      })()}

      {/* ADMIN UPLOAD MODAL */}
      <Dialog open={Boolean(uploadModal)} onOpenChange={(o) => !o && setUploadModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload Document for Employee</DialogTitle>
            <DialogDescription>Upload an onboarding or compliance document directly into the vault.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUploadSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Employee <span className="text-red-500">*</span></Label>
              <select
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={uploadEmployeeId}
                onChange={(e) => setUploadEmployeeId(e.target.value)}
                required
              >
                {employees.map((e) => (
                  <option key={e.id} value={String(e.id)}>
                    {e.firstName} {e.lastName}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Document Category <span className="text-red-500">*</span></Label>
              <select
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={uploadCategoryId}
                onChange={(e) => setUploadCategoryId(e.target.value)}
                required
              >
                {categories.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} ({c.is_required ? 'Mandatory' : 'Optional'})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Document Title <span className="text-red-500">*</span></Label>
              <Input value={uploadDocName} onChange={(e) => setUploadDocName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>File <span className="text-red-500">*</span></Label>
              <Input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUploadModal(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Uploading...' : 'Upload'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* REJECT DOCUMENT MODAL */}
      <Dialog open={Boolean(rejectDoc)} onOpenChange={(o) => !o && setRejectDoc(null)}>
        <DialogContent>
          {rejectDoc && (
            <>
              <DialogHeader>
                <DialogTitle>Reject Document</DialogTitle>
                <DialogDescription>
                  Provide a clear reason so the employee can re-upload &ldquo;{rejectDoc.document_name}&rdquo;.
                </DialogDescription>
              </DialogHeader>
              <Textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Blurry scan, address not visible, or expired document..."
                rows={3}
              />
              <DialogFooter>
                <Button variant="outline" onClick={() => setRejectDoc(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={submitting || !rejectionReason.trim()}
                  onClick={() => handleVerify(rejectDoc.id, 'rejected', rejectionReason.trim())}
                >
                  Confirm Reject
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* SECURE SHARE MODAL */}
      <Dialog open={Boolean(shareDoc)} onOpenChange={(o) => !o && setShareDoc(null)}>
        <DialogContent>
          {shareDoc && (
            <>
              <DialogHeader>
                <DialogTitle>Generate Secure Signed Share Link</DialogTitle>
                <DialogDescription>
                  Creates a time-limited signed URL for &ldquo;{shareDoc.document_name}&rdquo; and logs the share event.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Link Validity (Hours)</Label>
                  <select
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                    value={shareHours}
                    onChange={(e) => setShareHours(Number(e.target.value))}
                  >
                    <option value={1}>1 Hour</option>
                    <option value={4}>4 Hours</option>
                    <option value={24}>24 Hours</option>
                    <option value={72}>72 Hours</option>
                  </select>
                </div>
                {generatedShareUrl && (
                  <div className="flex gap-2">
                    <Input readOnly value={generatedShareUrl} className="font-mono text-xs" />
                    <Button
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(generatedShareUrl);
                        toast.success('Signed URL copied');
                      }}
                    >
                      Copy
                    </Button>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShareDoc(null)}>
                  Close
                </Button>
                <Button disabled={submitting} onClick={handleGenerateShareLink}>
                  {submitting ? 'Generating...' : 'Generate Signed Link'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* VERSION HISTORY & ROLLBACK MODAL */}
      <Dialog open={Boolean(historyDoc)} onOpenChange={(o) => !o && setHistoryDoc(null)}>
        <DialogContent>
          {historyDoc && (
            <>
              <DialogHeader>
                <DialogTitle>Version History — {historyDoc.document_name}</DialogTitle>
                <DialogDescription>Restore a previous submission if needed.</DialogDescription>
              </DialogHeader>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {(historyDoc.version_history || []).map((v) => (
                  <div key={v.version} className="flex items-center justify-between border rounded-lg p-3 text-sm">
                    <div>
                      <p className="font-medium">Version {v.version}</p>
                      <p className="text-xs text-muted-foreground">
                        Status: {v.verificationStatus || 'pending'} • Archived: {formatDate(v.archivedAt)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => handleViewFile(v.fileUrl)}>
                        View
                      </Button>
                      <Button
                        size="sm"
                        disabled={submitting}
                        onClick={() => handleRollbackVersion(historyDoc.id, v.version)}
                      >
                        Restore
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
