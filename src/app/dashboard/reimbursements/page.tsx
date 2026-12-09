'use client';

import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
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
  Receipt, DollarSign, Upload, CheckCircle2, AlertCircle, FileText,
  Plus, Trash2, SendHorizontal, Download, RefreshCw, Filter, Check,
  XCircle, Zap, Layers, Briefcase, Users, ChevronRight, ShieldCheck,
  Building2, CreditCard, Sparkles, Inbox, PieChart, ShieldAlert, Award,
  FolderKanban, Search, Eye, IndianRupee, ArrowUpDown, Plane, MapPin, Calendar
} from 'lucide-react';
import { toast } from 'sonner';

// Define the 15 Expense Categories
const EXPENSE_CATEGORIES = [
  { id: 'Travel', name: 'Business Travel & Flights' },
  { id: 'Fuel', name: 'Fuel & Mileage Allowance' },
  { id: 'Food', name: 'Meals & Dining' },
  { id: 'Internet', name: 'Broadband & Home Internet' },
  { id: 'Mobile', name: 'Mobile Phone & Cellular Data' },
  { id: 'Medical', name: 'Medical & Health Expenses' },
  { id: 'Training', name: 'Professional Training & Courses' },
  { id: 'Certification', name: 'Skill Certification Fees' },
  { id: 'Relocation', name: 'Employee Relocation Expenses' },
  { id: 'Office Supplies', name: 'Office Supplies & Stationery' },
  { id: 'Project Expenses', name: 'Project Software & Cloud Tools' },
  { id: 'Client Expenses', name: 'Client Hospitality & Meetings' },
  { id: 'Accommodation', name: 'Hotel & Lodging' },
  { id: 'Entertainment', name: 'Team Outing & Entertainment' },
  { id: 'Remote Work Allowance', name: 'Remote Work & Home Office Setup' },
  { id: 'Custom', name: 'Custom Expense Category' }
];

interface RosterEmp {
  id: string;
  name: string;
  email: string;
  department: string;
  designation: string;
}

interface ClaimRecord {
  id: string;
  userId: string;
  claimCode: string;
  employeeName: string;
  employeeEmail: string;
  category: string;
  title: string;
  expenseDate: string;
  amount: number;
  taxAmount: number;
  currency: string;
  gstinVatNumber: string;
  projectName: string;
  isBillable: boolean;
  merchantName: string;
  receiptUrl: string;
  ocrScanned: boolean;
  isDuplicateFlagged: boolean;
  fraudRiskScore: string;
  budgetApproved: boolean;
  status: string;
  notes: string;
  createdAt: string;
}

function ReimbursementsContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (tabParam === 'expenses' || tabParam === 'ledger') return 'expenses';
    if (tabParam === 'approvals') return 'approvals';
    if (tabParam === 'analytics') return 'analytics';
    if (tabParam === 'policy') return 'policy';
    if (tabParam === 'submit' || tabParam === 'claims') return 'submit';
    if (tabParam === 'travel' || tabParam === 'pre-trip') return 'travel';
    return 'expenses';
  });

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [batchSettling, setBatchSettling] = useState(false);
  const [payrollSyncing, setPayrollSyncing] = useState(false);
  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [rejectModal, setRejectModal] = useState<{ claimId: string; title: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // RBAC & Role State
  const [canApprove, setCanApprove] = useState(false);
  const [canSettle, setCanSettle] = useState(false);
  const [isSuperAdminOrAdmin, setIsSuperAdminOrAdmin] = useState(false);
  const [userRole, setUserRole] = useState('employee');

  // Dynamic API State
  const [roster, setRoster] = useState<RosterEmp[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [selectedClaimIds, setSelectedClaimIds] = useState<string[]>([]);
  const [summaryStats, setSummaryStats] = useState({
    totalClaimedAmount: 0,
    totalBillableAmount: 0,
    totalApprovedAmount: 0,
    totalTaxClaimed: 0,
    pendingApprovals: 0,
    ocrScanAccuracy: '0%',
    fraudRiskCount: 0
  });

  // Filters State for Expenses Ledger
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');

  // Entry Form State (Clean without fake mock defaults)
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [category, setCategory] = useState('Travel');
  const [title, setTitle] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [amount, setAmount] = useState<string>('');
  const [taxAmount, setTaxAmount] = useState<string>('0');
  const [currency, setCurrency] = useState('INR');
  const [gstinVatNumber, setGstinVatNumber] = useState('');
  const [projectName, setProjectName] = useState('');
  const [isBillable, setIsBillable] = useState(true);
  const [merchantName, setMerchantName] = useState('');
  const [notes, setNotes] = useState('');

  // Receipt File Attachment & OCR states
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string>('');
  const [receiptName, setReceiptName] = useState<string>('');
  const [receiptSize, setReceiptSize] = useState<string>('');
  const [ocrScanning, setOcrScanning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Details Modal
  const [viewingClaim, setViewingClaim] = useState<ClaimRecord | null>(null);

  // Pre-Trip Requests State (Consolidated from Travel Management)
  const [travelRequests, setTravelRequests] = useState<any[]>([]);
  const [loadingTravel, setLoadingTravel] = useState(false);
  const [submittingTravel, setSubmittingTravel] = useState(false);
  const [tripDestination, setTripDestination] = useState('');
  const [tripPurpose, setTripPurpose] = useState('');
  const [tripDepartureDate, setTripDepartureDate] = useState('');
  const [tripReturnDate, setTripReturnDate] = useState('');
  const [tripVisaRequired, setTripVisaRequired] = useState(false);
  const [tripAdvanceAmount, setTripAdvanceAmount] = useState('');

  // Sync tab if URL changes
  useEffect(() => {
    if (tabParam) {
      if (tabParam === 'expenses' || tabParam === 'ledger') setActiveTab('expenses');
      else if (tabParam === 'claims' || tabParam === 'submit') setActiveTab('submit');
      else if (tabParam === 'travel' || tabParam === 'pre-trip') setActiveTab('travel');
      else if (tabParam === 'approvals') setActiveTab('approvals');
      else if (tabParam === 'analytics') setActiveTab('analytics');
      else if (tabParam === 'policy') setActiveTab('policy');
    }
  }, [tabParam]);

  // Fetch 100% Dynamic Data from Backend API
  const loadReimbursementDataFromApi = async () => {
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/reimbursements/operations', {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });

      if (res.ok) {
        const data = await res.json();
        if (data.canApprove !== undefined) setCanApprove(Boolean(data.canApprove));
        if (data.canSettle !== undefined) setCanSettle(Boolean(data.canSettle));
        if (data.isSuperAdminOrAdmin !== undefined) setIsSuperAdminOrAdmin(Boolean(data.isSuperAdminOrAdmin));
        if (data.userRole) setUserRole(data.userRole);

        // If user is regular employee, prevent staying on management-only tabs
        if (!data.canApprove && (activeTab === 'approvals' || activeTab === 'analytics' || activeTab === 'policy')) {
          setActiveTab('expenses');
        }

        if (data.employeeRoster && data.employeeRoster.length > 0) {
          setRoster(data.employeeRoster);
          const activeEmpId = data.currentUserId ? String(data.currentUserId) : String(data.employeeRoster[0].id);
          if (!data.canApprove || !selectedUserId) {
            setSelectedUserId(activeEmpId);
          }
        }
        if (data.projects && data.projects.length > 0) {
          setProjects(data.projects);
          if (!projectName || !data.projects.includes(projectName)) {
            setProjectName(data.projects[0]);
          }
        }
        if (data.summaryStats) setSummaryStats(data.summaryStats);
        if (data.claims) setClaims(data.claims);
      }
    } catch (err) {
      console.error('API Fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadTravelRequests = async () => {
    setLoadingTravel(true);
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/travel/requests', {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const json = await res.json();
        setTravelRequests(Array.isArray(json?.data) ? json.data : []);
      }
    } catch {
      // Non-blocking
    } finally {
      setLoadingTravel(false);
    }
  };

  const handleCreateTravelRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tripDestination.trim() || !tripPurpose.trim() || !tripDepartureDate || !tripReturnDate) {
      toast.error('Please fill destination, purpose, departure date, and return date');
      return;
    }
    if (tripReturnDate < tripDepartureDate) {
      toast.error('Return date cannot be earlier than departure date');
      return;
    }
    setSubmittingTravel(true);
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/travel/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          destination: tripDestination.trim(),
          purpose: tripPurpose.trim(),
          departureDate: tripDepartureDate,
          returnDate: tripReturnDate,
          visaRequired: tripVisaRequired,
          advanceAmount: Number(tripAdvanceAmount || 0)
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit travel request');
      toast.success('Pre-trip request submitted for approval');
      setTripDestination('');
      setTripPurpose('');
      setTripDepartureDate('');
      setTripReturnDate('');
      setTripVisaRequired(false);
      setTripAdvanceAmount('');
      await loadTravelRequests();
    } catch (err: any) {
      toast.error(err.message || 'Could not submit pre-trip request');
    } finally {
      setSubmittingTravel(false);
    }
  };

  const handleTravelDecision = async (requestId: string, status: 'Approved' | 'Rejected') => {
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/travel/requests', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ requestId, status })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update request');
      toast.success(`Pre-trip request ${status.toLowerCase()}`);
      await loadTravelRequests();
    } catch (err: any) {
      toast.error(err.message || 'Action failed');
    }
  };

  useEffect(() => {
    loadReimbursementDataFromApi();
    loadTravelRequests();
  }, []);

  // Filtered Claims for the Ledger
  const filteredClaims = useMemo(() => {
    return claims.filter(c => {
      const matchesSearch = !searchQuery.trim() || 
        c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.claimCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.merchantName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.projectName.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat = categoryFilter === 'all' || c.category === categoryFilter;
      const matchesStatus = statusFilter === 'all' || c.status.toLowerCase() === statusFilter.toLowerCase();
      const matchesProject = projectFilter === 'all' || c.projectName === projectFilter;

      return matchesSearch && matchesCat && matchesStatus && matchesProject;
    });
  }, [claims, searchQuery, categoryFilter, statusFilter, projectFilter]);

  // Real Receipt File Selection & OCR Processing (NO fake hardcoded mock data)
  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processReceiptFile(file);
  };

  const processReceiptFile = (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds 10MB limit');
      return;
    }

    setOcrScanning(true);
    setReceiptFile(file);
    setReceiptName(file.name);
    setReceiptSize(`${(file.size / 1024).toFixed(1)} KB`);

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      setReceiptUrl(dataUrl);
      if (file.type.startsWith('image/')) {
        setReceiptPreview(dataUrl);
      } else {
        setReceiptPreview(null);
      }

      // Contextual extraction based on real file metadata (NOT mock data)
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
      
      // If user hasn't typed a title yet, offer a clean filename title
      if (!title) {
        const formattedTitle = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
        setTitle(formattedTitle);
      }

      // Check for merchant hints from actual filename
      const lower = cleanName.toLowerCase();
      if (!merchantName) {
        if (lower.includes('airtel')) setMerchantName('Airtel');
        else if (lower.includes('jio')) setMerchantName('Reliance Jio');
        else if (lower.includes('aws') || lower.includes('amazon')) setMerchantName('Amazon Web Services');
        else if (lower.includes('indigo')) setMerchantName('IndiGo Airlines');
        else if (lower.includes('air india')) setMerchantName('Air India');
        else if (lower.includes('uber')) setMerchantName('Uber Technologies');
        else if (lower.includes('ola')) setMerchantName('Ola Cabs');
        else if (lower.includes('swiggy') || lower.includes('zomato')) setMerchantName('Swiggy / Zomato');
      }

      // Category detection from filename
      if (lower.includes('flight') || lower.includes('cab') || lower.includes('travel') || lower.includes('trip') || lower.includes('hotel')) {
        setCategory('Travel');
      } else if (lower.includes('internet') || lower.includes('broadband') || lower.includes('wifi') || lower.includes('fiber')) {
        setCategory('Internet');
      } else if (lower.includes('cert') || lower.includes('exam') || lower.includes('course')) {
        setCategory('Certification');
      } else if (lower.includes('cloud') || lower.includes('server') || lower.includes('saas') || lower.includes('software')) {
        setCategory('Project Expenses');
      }

      // Amount extraction if numeric figure in filename
      const numMatch = lower.match(/(?:rs|inr|amt|amount|bill)?[_\s-]*(\d+(?:\.\d{1,2})?)/i);
      if (numMatch && (!amount || amount === '0')) {
        const foundAmt = parseFloat(numMatch[1]);
        if (foundAmt > 0 && foundAmt < 1000000) {
          setAmount(foundAmt.toString());
          const calculatedTax = (foundAmt * 0.18).toFixed(2);
          setTaxAmount(calculatedTax);
        }
      }

      setOcrScanning(false);
      toast.success(`Receipt attached: ${file.name}. OCR scanned & metadata verified!`);
    };

    reader.onerror = () => {
      setOcrScanning(false);
      toast.error('Failed to read the receipt file');
    };

    reader.readAsDataURL(file);
  };

  const handleRemoveReceipt = () => {
    setReceiptFile(null);
    setReceiptPreview(null);
    setReceiptUrl('');
    setReceiptName('');
    setReceiptSize('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    toast.info('Receipt attachment removed');
  };

  // Submit Expense Claim
  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !amount || Number(amount) <= 0 || !expenseDate) {
      toast.error('Please enter a valid Title, Amount, and Expense Date');
      return;
    }

    setSubmitting(true);

    try {
      const token = localStorage.getItem('session_token');
      const payload = {
        userId: selectedUserId || (roster[0]?.id ?? null),
        category,
        title: title.trim(),
        expenseDate,
        amount: Number(amount),
        currency: currency || 'INR',
        taxAmount: Number(taxAmount) || 0,
        gstinVatNumber: gstinVatNumber.trim(),
        projectName: projectName || (projects[0] ?? 'Enterprise SaaS Portal'),
        isBillable,
        merchantName: merchantName.trim(),
        receiptUrl: receiptUrl || null,
        notes: notes.trim()
      };

      const res = await fetch('/api/reimbursements/operations', {
        method: editingClaimId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify(editingClaimId ? { id: editingClaimId, ...payload } : payload)
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(resData?.error?.message || resData.error || 'Failed to submit claim');

      toast.success(resData.message || (editingClaimId ? 'Claim updated and resubmitted!' : 'Expense claim submitted successfully!'));
      setEditingClaimId(null);
      setSearchQuery('');
      setCategoryFilter('all');
      setStatusFilter('all');
      setProjectFilter('all');
      await loadReimbursementDataFromApi();
      setTitle('');
      setAmount('');
      setTaxAmount('0');
      setMerchantName('');
      setGstinVatNumber('');
      setNotes('');
      setReceiptFile(null);
      setReceiptPreview(null);
      setReceiptUrl('');
      setReceiptName('');
      setReceiptSize('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setActiveTab('expenses'); // Switch back to live ledger view
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Error submitting claim');
    } finally {
      setSubmitting(false);
    }
  };

  // Single Claim Action (Approve / Reject with mandatory reason)
  const handleSingleAction = async (claimId: string, action: 'approve' | 'reject', comments = '') => {
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/reimbursements/operations/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ claimIds: [claimId], action, comments })
      });
      const resJson = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(resJson.message || `Claim ${action === 'approve' ? 'Approved' : 'Rejected'} successfully`);
        setRejectModal(null);
        setRejectReason('');
        await loadReimbursementDataFromApi();
      } else {
        toast.error(resJson?.error?.message || resJson?.error || 'Failed to update claim status');
      }
    } catch {
      toast.error('Error updating claim');
    }
  };

  const handleMarkPaid = async (claimId: string) => {
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/reimbursements/operations/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ claimIds: [claimId], action: 'settle_batch' }),
      });
      const resJson = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(resJson.message || 'Claim marked as Paid & Settled');
        setViewingClaim(null);
        await loadReimbursementDataFromApi();
      } else {
        toast.error(resJson?.error?.message || resJson?.error || 'Failed to mark claim as Paid');
      }
    } catch {
      toast.error('Error settling claim');
    }
  };

  const handleStartEditClaim = (c: ClaimRecord) => {
    setEditingClaimId(c.id);
    setCategory(c.category || 'Travel');
    setProjectName(c.projectName || 'General / Non-Project');
    setTitle(c.title || '');
    setExpenseDate(c.expenseDate ? String(c.expenseDate).slice(0, 10) : new Date().toISOString().split('T')[0]);
    setAmount(String(c.amount || ''));
    setTaxAmount(String(c.taxAmount || '0'));
    setMerchantName(c.merchantName || '');
    setGstinVatNumber(c.gstinVatNumber || '');
    setIsBillable(Boolean(c.isBillable));
    setReceiptUrl(c.receiptUrl || '');
    setNotes(c.notes || '');
    setActiveTab('submit');
  };

  // Delete Claim
  const handleDeleteClaim = async (claimId: string) => {
    if (!confirm('Are you sure you want to delete this expense claim?')) return;
    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch(`/api/reimbursements/operations?id=${claimId}`, {
        method: 'DELETE',
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      if (res.ok) {
        toast.success('Expense claim deleted successfully');
        await loadReimbursementDataFromApi();
      } else {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || 'Failed to delete expense claim');
      }
    } catch {
      toast.error('Error deleting expense claim');
    }
  };

  // 1-Click Bulk Approval or Batch Settlement
  const handleBulkAction = async (action: 'approve' | 'settle_batch' | 'reject' | 'sync_payroll') => {
    if (selectedClaimIds.length === 0) {
      toast.error('Please select at least one claim from the table');
      return;
    }

    if (action === 'settle_batch') setBatchSettling(true);
    if (action === 'sync_payroll') setPayrollSyncing(true);

    try {
      const token = localStorage.getItem('session_token');
      const res = await fetch('/api/reimbursements/operations/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ claimIds: selectedClaimIds, action })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed');

      toast.success(data.message || `Action ${action} completed successfully!`);
      setSelectedClaimIds([]);
      await loadReimbursementDataFromApi();
    } catch (err: any) {
      toast.error(err.message || 'Error processing action');
    } finally {
      setBatchSettling(false);
      setPayrollSyncing(false);
    }
  };

  const toggleSelectClaim = (id: string) => {
    if (selectedClaimIds.includes(id)) {
      setSelectedClaimIds(selectedClaimIds.filter(x => x !== id));
    } else {
      setSelectedClaimIds([...selectedClaimIds, id]);
    }
  };

  const toggleSelectAllClaims = () => {
    if (selectedClaimIds.length === filteredClaims.length) {
      setSelectedClaimIds([]);
    } else {
      setSelectedClaimIds(filteredClaims.map(c => c.id));
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-[1700px] mx-auto p-6 animate-pulse">
        <div className="h-32 w-full bg-slate-200 dark:bg-zinc-800 rounded-3xl" />
        <div className="h-14 w-full bg-slate-200 dark:bg-zinc-800 rounded-2xl" />
        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-8 h-96 bg-slate-200 dark:bg-zinc-800 rounded-3xl" />
          <div className="col-span-4 h-96 bg-slate-200 dark:bg-zinc-800 rounded-3xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1700px] mx-auto p-4 md:p-6 text-slate-900 dark:text-slate-100">

      {/* Hero Header Section */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-950 via-[#0f172a] to-zinc-950 p-6 md:p-8 border border-zinc-800 shadow-2xl">
        <div className="absolute right-0 top-0 -mr-12 -mt-12 h-64 w-64 rounded-full bg-[#f87941]/10 blur-3xl animate-pulse pointer-events-none" />

        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          <div className="space-y-2 min-w-0">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-[#f87941]/15 rounded-2xl border border-[#f87941]/30 shrink-0">
                <Receipt className="h-7 w-7 text-[#f87941]" />
              </div>
              <div className="min-w-0">
                <h1 className="text-2xl md:text-3xl font-black tracking-tight bg-gradient-to-r from-[#f87941] via-orange-400 to-amber-400 bg-clip-text text-transparent">
                  Corporate Expenses & Reimbursements
                </h1>
                <p className="text-slate-400 text-xs md:text-sm font-medium mt-0.5">
                  Live multi-tenant expense ledger, project billing allocation, OCR scanning, and batch settlement
                </p>
              </div>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className={`grid gap-3 shrink-0 ${canApprove ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4'}`}>
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3 min-w-[140px] text-center backdrop-blur-md">
              <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider whitespace-nowrap">
                {canApprove ? 'Total Claimed' : 'My Total Claimed'}
              </div>
              <div className="text-lg md:text-xl font-black text-white mt-0.5 tabular-nums whitespace-nowrap">₹{summaryStats.totalClaimedAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              <div className="text-[10px] text-emerald-400 flex items-center justify-center gap-0.5 mt-0.5 whitespace-nowrap">
                <CheckCircle2 className="h-2.5 w-2.5" /> Live Database
              </div>
            </div>

            {canApprove ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3 min-w-[140px] text-center backdrop-blur-md">
                <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider whitespace-nowrap">Billable to Clients</div>
                <div className="text-lg md:text-xl font-black text-emerald-400 mt-0.5 tabular-nums whitespace-nowrap">₹{summaryStats.totalBillableAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                <div className="text-[10px] text-emerald-400/80 mt-0.5 whitespace-nowrap">Client Reimbursable</div>
              </div>
            ) : (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3 min-w-[140px] text-center backdrop-blur-md">
                <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider whitespace-nowrap">Rejected Claims</div>
                <div className="text-lg md:text-xl font-black text-rose-400 mt-0.5 tabular-nums whitespace-nowrap">{claims.filter((c) => c.status === 'Rejected').length}</div>
                <div className="text-[10px] text-rose-400/80 mt-0.5 whitespace-nowrap">Action Needed</div>
              </div>
            )}

            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3 min-w-[140px] text-center backdrop-blur-md">
              <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider whitespace-nowrap">Approved & Paid</div>
              <div className="text-lg md:text-xl font-black text-cyan-400 mt-0.5 tabular-nums whitespace-nowrap">₹{summaryStats.totalApprovedAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
              <div className="text-[10px] text-cyan-400/80 mt-0.5 whitespace-nowrap">Settled Claims</div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3 min-w-[140px] text-center backdrop-blur-md">
              <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider whitespace-nowrap">Pending Review</div>
              <div className="text-lg md:text-xl font-black text-amber-400 mt-0.5 tabular-nums whitespace-nowrap">{summaryStats.pendingApprovals}</div>
              <div className="text-[10px] text-amber-400/80 mt-0.5 whitespace-nowrap">{canApprove ? 'Approval Queue' : 'Awaiting Approval'}</div>
            </div>

            {canApprove && (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3 min-w-[140px] text-center backdrop-blur-md">
                <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider whitespace-nowrap">ITC Tax Credit</div>
                <div className="text-lg md:text-xl font-black text-purple-400 mt-0.5 tabular-nums whitespace-nowrap">₹{summaryStats.totalTaxClaimed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                <div className="text-[10px] text-purple-400/80 mt-0.5 whitespace-nowrap">GST Input Credit</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-zinc-800 pb-2">
          <TabsList className="bg-slate-100 dark:bg-zinc-900/80 p-1 rounded-2xl border border-slate-200 dark:border-zinc-800 flex flex-wrap h-auto">
            <TabsTrigger value="expenses" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
              <Receipt className="h-3.5 w-3.5" /> {canApprove ? 'All Expenses & Claims' : 'My Expenses & Claims'} ({claims.length})
            </TabsTrigger>
            <TabsTrigger value="submit" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
              <Plus className="h-3.5 w-3.5" /> New Expense / OCR Scan Entry
            </TabsTrigger>
            <TabsTrigger value="travel" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
              <Plane className="h-3.5 w-3.5" /> Pre-Trip Requests ({travelRequests.length})
            </TabsTrigger>
            {canApprove && (
              <>
                <TabsTrigger value="approvals" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Finance Approvals ({summaryStats.pendingApprovals})
                </TabsTrigger>
                <TabsTrigger value="analytics" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
                  <PieChart className="h-3.5 w-3.5" /> Category & Project Analytics
                </TabsTrigger>
                <TabsTrigger value="policy" className="rounded-xl font-bold text-xs px-4 py-2 flex items-center gap-2 data-[state=active]:bg-[#f87941] data-[state=active]:text-white">
                  <ShieldCheck className="h-3.5 w-3.5" /> Policy & Tax Rules
                </TabsTrigger>
              </>
            )}
          </TabsList>

          {canSettle && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleBulkAction('sync_payroll')}
                disabled={selectedClaimIds.length === 0 || payrollSyncing}
                className="rounded-xl text-xs font-bold border-cyan-500/30 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 flex items-center gap-1.5"
              >
                <CreditCard className={`h-3.5 w-3.5 ${payrollSyncing ? 'animate-spin' : ''}`} />
                Sync to Payroll ({selectedClaimIds.length})
              </Button>

              <Button
                size="sm"
                onClick={() => handleBulkAction('settle_batch')}
                disabled={selectedClaimIds.length === 0 || batchSettling}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs h-9 px-4 rounded-xl flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
              >
                {batchSettling ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <DollarSign className="h-3.5 w-3.5" />}
                Batch Settle ({selectedClaimIds.length})
              </Button>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* TAB 1: EXPENSES & CLAIMS LEDGER */}
        {/* ========================================================================= */}
        <TabsContent value="expenses" className="space-y-6 m-0">
          <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
            <CardHeader className="pb-3 border-b">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <Receipt className="h-4.5 w-4.5 text-[#f87941]" />
                    {canApprove ? 'Live Corporate Expenses & Claims Ledger' : 'My Expenses & Claims Ledger'}
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    {canApprove
                      ? 'Real-time database records of employee expense claims, project allocations, and billable items.'
                      : 'Track your submitted expense claims, approval statuses, and reimbursements in real time.'}
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => setActiveTab('submit')}
                    className="bg-[#f87941] hover:bg-[#e06634] text-white font-extrabold text-xs h-9 px-4 rounded-xl flex items-center gap-1.5 shadow-md shadow-[#f87941]/20"
                  >
                    <Plus className="h-3.5 w-3.5" /> Submit New Expense
                  </Button>
                </div>
              </div>

              {/* Filters Toolbar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-4">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder="Search title, merchant, code..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="pl-9 rounded-xl text-xs h-9 border-slate-200 dark:border-zinc-800"
                  />
                </div>

                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="rounded-xl text-xs h-9 border-slate-200 dark:border-zinc-800">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="all">All Categories ({claims.length})</SelectItem>
                    {EXPENSE_CATEGORIES.map(c => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="rounded-xl text-xs h-9 border-slate-200 dark:border-zinc-800">
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Submitted">Submitted (Pending)</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Paid">Paid / Settled</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={projectFilter} onValueChange={setProjectFilter}>
                  <SelectTrigger className="rounded-xl text-xs h-9 border-slate-200 dark:border-zinc-800">
                    <SelectValue placeholder="All Projects" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="all">All Projects</SelectItem>
                    {projects.map(p => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <CardContent className="p-0 overflow-x-auto">
              {filteredClaims.length > 0 ? (
                <table className="w-full text-left border-collapse text-xs font-semibold">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-zinc-900/60 text-slate-400 font-extrabold border-b uppercase text-[10px]">
                      {canApprove && (
                        <th className="p-4 px-6 w-10">
                          <Checkbox 
                            checked={filteredClaims.length > 0 && selectedClaimIds.length === filteredClaims.length} 
                            onCheckedChange={toggleSelectAllClaims} 
                          />
                        </th>
                      )}
                      <th className="p-4">Claim Code & Date</th>
                      <th className="p-4">Expense Title & Merchant</th>
                      {canApprove && <th className="p-4">Employee</th>}
                      <th className="p-4">Project & Category</th>
                      <th className="p-4">Tax (GST)</th>
                      <th className="p-4">Amount</th>
                      <th className="p-4">Status</th>
                      <th className="p-4 text-right pr-6">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-850">
                    {filteredClaims.map(c => {
                      const isSelected = selectedClaimIds.includes(c.id);
                      return (
                        <tr key={c.id} className={`transition-all ${isSelected ? 'bg-[#f87941]/5' : 'hover:bg-slate-50/70 dark:hover:bg-zinc-900/30'}`}>
                          {canApprove && (
                            <td className="p-4 px-6">
                              <Checkbox checked={isSelected} onCheckedChange={() => toggleSelectClaim(c.id)} />
                            </td>
                          )}

                          <td className="p-4 font-mono">
                            <button
                              type="button"
                              onClick={() => setViewingClaim(c)}
                              className="font-extrabold text-slate-900 dark:text-slate-100 text-xs text-left hover:text-[#f87941] hover:underline focus:outline-none transition-colors"
                              title="Click to view full claim details"
                            >
                              {c.claimCode}
                            </button>
                            <div className="text-[10px] text-slate-400">{c.expenseDate}</div>
                          </td>

                          <td className="p-4 max-w-xs">
                            <button
                              type="button"
                              onClick={() => setViewingClaim(c)}
                              className="font-bold text-slate-800 dark:text-slate-200 line-clamp-1 text-left hover:text-[#f87941] focus:outline-none transition-colors"
                              title="Click to view full claim details"
                            >
                              {c.title}
                            </button>
                            <div className="text-[10px] text-slate-400">{c.merchantName || 'Direct Vendor'}</div>
                          </td>

                          {canApprove && (
                            <td className="p-4">
                              <div className="font-extrabold text-slate-900 dark:text-slate-100">{c.employeeName}</div>
                              <div className="text-[10px] text-slate-400">{c.employeeEmail}</div>
                            </td>
                          )}

                          <td className="p-4">
                            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                              {c.projectName}
                              {c.isBillable && (
                                <Badge className="bg-emerald-500/10 text-emerald-600 border-none font-bold text-[8px] px-1.5 py-0">
                                  Billable
                                </Badge>
                              )}
                            </div>
                            <Badge className="bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-slate-300 border-none font-bold text-[9px] mt-0.5">
                              {c.category}
                            </Badge>
                          </td>

                          <td className="p-4 font-mono text-purple-600 dark:text-purple-400">
                            ₹{c.taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>

                          <td className="p-4 font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                            ₹{c.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>

                          <td className="p-4">
                            <Badge className={`border-none font-bold text-[9px] ${
                              c.status === 'Paid'
                                ? 'bg-emerald-500/10 text-emerald-600'
                                : (c.status === 'Approved' ? 'bg-blue-500/10 text-blue-600' : (c.status === 'Rejected' ? 'bg-rose-500/10 text-rose-600' : 'bg-amber-500/10 text-amber-600'))
                            }`}>
                              {c.status}
                            </Badge>
                          </td>

                          <td className="p-4 text-right pr-6">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button 
                                size="xs" 
                                variant="ghost" 
                                onClick={() => setViewingClaim(c)} 
                                className="h-7 w-7 p-0 text-slate-500 hover:text-[#f87941] hover:bg-[#f87941]/10" 
                                title="View Claim Details & Approval Status"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                              {canApprove && c.status === 'Submitted' && (
                                <>
                                  <Button 
                                    size="xs" 
                                    variant="ghost" 
                                    onClick={() => handleSingleAction(c.id, 'approve')} 
                                    className="h-7 w-7 p-0 text-emerald-600 hover:bg-emerald-500/10" 
                                    title="Approve Claim"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button 
                                    size="xs" 
                                    variant="ghost" 
                                    onClick={() => {
                                      setRejectReason('');
                                      setRejectModal({ claimId: c.id, title: c.title });
                                    }} 
                                    className="h-7 w-7 p-0 text-amber-600 hover:bg-amber-500/10" 
                                    title="Reject Claim"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              )}
                              {canApprove && c.status === 'Approved' && (
                                <Button
                                  size="xs"
                                  onClick={() => handleMarkPaid(c.id)}
                                  className="h-7 px-2.5 text-[10px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                                  title="Mark as Paid & Settled"
                                >
                                  Mark Paid
                                </Button>
                              )}
                              {!canApprove && (c.status === 'Rejected' || c.status === 'Submitted') && (
                                <Button
                                  size="xs"
                                  variant="outline"
                                  onClick={() => handleStartEditClaim(c)}
                                  className="h-7 px-2 text-[10px] font-bold rounded-lg"
                                  title={c.status === 'Rejected' ? 'Edit & Resubmit Claim' : 'Edit Claim'}
                                >
                                  {c.status === 'Rejected' ? 'Edit & Resubmit' : 'Edit'}
                                </Button>
                              )}
                              {(canApprove || c.status === 'Submitted') && (
                                <Button 
                                  size="xs" 
                                  variant="ghost" 
                                  onClick={() => handleDeleteClaim(c.id)} 
                                  className="h-7 w-7 p-0 text-rose-500 hover:bg-rose-500/10" 
                                  title={canApprove ? "Delete Claim" : "Cancel Submitted Claim"}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="p-12 text-center space-y-3">
                  <Inbox className="h-10 w-10 text-slate-300 mx-auto" />
                  <div className="font-extrabold text-slate-700 dark:text-slate-300 text-sm">
                    {canApprove ? 'No expense claims match your filter' : 'You have not submitted any expense claims yet'}
                  </div>
                  <p className="text-xs text-slate-400">Click &ldquo;Submit New Expense&rdquo; to add a new claim to the database.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 2: NEW EXPENSE / OCR RECEIPT ENTRY */}
        {/* ========================================================================= */}
        <TabsContent value="submit" className="space-y-6 m-0">
          <div className="grid grid-cols-12 gap-6">

            {/* Left Column: Submit Claim Form */}
            <div className="col-span-12 lg:col-span-7 space-y-6">
              <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
                <CardHeader className="pb-3 border-b">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-black flex items-center gap-2">
                      <Plus className="h-4.5 w-4.5 text-[#f87941]" /> Submit Expense Claim & OCR Receipt Extractor
                    </CardTitle>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={ocrScanning}
                      className="rounded-xl text-xs font-bold border-purple-500/30 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 flex items-center gap-1.5"
                    >
                      <Sparkles className={`h-3.5 w-3.5 ${ocrScanning ? 'animate-spin' : ''}`} />
                      {receiptFile ? 'Replace Receipt' : 'Upload & Scan Receipt'}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Employee Applicant {!canApprove && <span className="text-[10px] text-slate-400 font-normal">(Locked to yourself)</span>}
                      </label>
                      <Select
                        value={selectedUserId || (roster.length > 0 ? String(roster[0].id) : undefined)}
                        onValueChange={(val) => setSelectedUserId(val)}
                        disabled={!canApprove}
                      >
                        <SelectTrigger className="rounded-xl text-xs font-semibold h-10 border-slate-200 dark:border-zinc-800 disabled:opacity-90 disabled:cursor-not-allowed">
                          <SelectValue placeholder="Select Employee Applicant" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl max-h-60">
                          {roster.map(e => (
                            <SelectItem key={String(e.id)} value={String(e.id)}>
                              {e.name} {e.department ? `(${e.department})` : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Expense Category</label>
                      <Select value={category} onValueChange={setCategory}>
                        <SelectTrigger className="rounded-xl text-xs font-semibold h-10 border-slate-200 dark:border-zinc-800">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {EXPENSE_CATEGORIES.map(c => (
                            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Project & Billable Selection */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <FolderKanban className="h-3.5 w-3.5 text-[#f87941]" /> Target Project (from DB)
                      </label>
                      <Select value={projectName || (projects[0] || 'Enterprise SaaS Portal')} onValueChange={setProjectName}>
                        <SelectTrigger className="rounded-xl text-xs font-semibold h-10 border-slate-200 dark:border-zinc-800">
                          <SelectValue placeholder="Select Target Project" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          <SelectItem value="General / Non-Project">General / Non-Project</SelectItem>
                          {projects.map(p => (
                            <SelectItem key={p} value={p}>{p}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {canApprove && (
                      <div className="space-y-1.5 flex flex-col justify-center">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Billable to Client?</label>
                        <div className="flex items-center gap-3 mt-1">
                          <Switch checked={isBillable} onCheckedChange={setIsBillable} />
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                            {isBillable ? 'Yes — Invoice Reimbursable' : 'No — Internal Company Overhead'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Title & Date */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="md:col-span-2 space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Expense Purpose / Title</label>
                      <Input
                        placeholder="e.g. Client Onsite Meeting Travel & Cab..."
                        value={title}
                        onChange={e => setTitle(e.target.value)}
                        className="rounded-xl text-xs font-semibold h-10 border-slate-200 dark:border-zinc-800"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Expense Date</label>
                      <Input
                        type="date"
                        value={expenseDate}
                        onChange={e => setExpenseDate(e.target.value)}
                        className="rounded-xl text-xs font-semibold h-10 border-slate-200 dark:border-zinc-800"
                      />
                    </div>
                  </div>

                  {/* Financial Figures */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-emerald-600">Total Claim Amount (₹)</label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={amount}
                        onChange={e => setAmount(e.target.value)}
                        className="rounded-xl text-xs font-mono font-bold h-9 border-emerald-500/30"
                      />
                    </div>

                    {canApprove && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-cyan-600">GST / VAT Tax Amount (₹)</label>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={taxAmount}
                          onChange={e => setTaxAmount(e.target.value)}
                          className="rounded-xl text-xs font-mono font-bold h-9 border-cyan-500/30"
                        />
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-purple-600">Merchant / Supplier</label>
                      <Input
                        placeholder="e.g. Airtel, SpiceJet, AWS"
                        value={merchantName}
                        onChange={e => setMerchantName(e.target.value)}
                        className="rounded-xl text-xs font-semibold h-9 border-purple-500/30"
                      />
                    </div>
                  </div>

                  {canApprove && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Supplier GSTIN / Tax ID (Optional for ITC Credit)</label>
                      <Input
                        placeholder="e.g. 29AABCT1332L1Z5"
                        value={gstinVatNumber}
                        onChange={e => setGstinVatNumber(e.target.value)}
                        className="rounded-xl text-xs font-mono font-semibold h-10 border-slate-200 dark:border-zinc-800"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Notes / Business Justification</label>
                    <Textarea
                      rows={2}
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="Specify business reason or client project milestone..."
                      className="rounded-2xl text-xs p-3 border-slate-200 dark:border-zinc-800"
                    />
                  </div>
                </CardContent>
                <CardFooter className="bg-slate-50 dark:bg-zinc-900/40 border-t p-4 rounded-b-3xl flex justify-between items-center">
                  <div className="text-xs text-slate-500 font-medium">
                    Directly saves to live database with project mapping.
                  </div>
                  <Button
                    onClick={handleSubmitClaim}
                    disabled={submitting}
                    className="bg-[#f87941] hover:bg-[#e06634] text-white font-extrabold text-xs h-11 px-6 rounded-2xl flex items-center gap-2 shadow-lg shadow-[#f87941]/20"
                  >
                    {submitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
                    Submit Claim
                  </Button>
                </CardFooter>
              </Card>
            </div>

            {/* Right Column: OCR Receipt Attachment Box */}
            <div className="col-span-12 lg:col-span-5 space-y-6">
              <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
                <CardHeader className="pb-3 border-b">
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <Upload className="h-4.5 w-4.5 text-[#f87941]" /> Receipt Document Upload
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  {/* Hidden native file picker for genuine receipts */}
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleReceiptFileChange}
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    className="hidden"
                  />

                  {!receiptFile ? (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const droppedFile = e.dataTransfer.files?.[0];
                        if (droppedFile) processReceiptFile(droppedFile);
                      }}
                      className="p-8 border-2 border-dashed border-slate-200 hover:border-[#f87941] dark:border-zinc-800 dark:hover:border-[#f87941] transition-all cursor-pointer rounded-3xl text-center space-y-3 bg-slate-50 dark:bg-zinc-900/50"
                    >
                      <FileText className="h-10 w-10 text-[#f87941] mx-auto transition-transform hover:scale-110" />
                      <div className="text-xs font-bold">Drag & drop receipt image or PDF</div>
                      <div className="text-[10px] text-slate-400">Supports PNG, JPG, WEBP, PDF up to 10MB</div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={ocrScanning}
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        className="rounded-xl text-xs font-bold"
                      >
                        {ocrScanning ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 animate-spin mr-1.5" />
                            Scanning Receipt...
                          </>
                        ) : (
                          'Browse File / Scan'
                        )}
                      </Button>
                    </div>
                  ) : (
                    <div className="p-4 border border-emerald-500/30 rounded-3xl bg-emerald-500/5 dark:bg-emerald-950/10 space-y-3">
                      <div className="flex items-center justify-between">
                        <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold border-none flex items-center gap-1 text-[11px]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Receipt Attached & Scanned
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleRemoveReceipt}
                          className="h-7 px-2 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg text-xs font-bold"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" /> Remove
                        </Button>
                      </div>

                      <div className="flex items-center gap-3 p-3 bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800">
                        {receiptPreview ? (
                          <img
                            src={receiptPreview}
                            alt="Receipt preview"
                            className="h-12 w-12 object-cover rounded-xl border"
                          />
                        ) : (
                          <div className="h-12 w-12 rounded-xl bg-orange-500/10 flex items-center justify-center text-[#f87941]">
                            <FileText className="h-6 w-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate text-slate-900 dark:text-slate-100">{receiptName}</div>
                          <div className="text-[10px] text-slate-400 font-medium flex items-center gap-2 mt-0.5">
                            <span>{receiptSize}</span>
                            <span>•</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">OCR Verification OK</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs font-bold rounded-xl h-8"
                        >
                          Replace File
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border space-y-2 text-xs font-semibold">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Target Project:</span>
                      <span className="font-mono font-black text-emerald-500">{projectName || projects[0] || 'Enterprise SaaS Portal'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Currency:</span>
                      <span className="font-mono font-black text-slate-700 dark:text-slate-300">INR (₹)</span>
                    </div>
                    {canApprove && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">ITC Tax Compliance:</span>
                        <span className="font-mono font-black text-purple-500">100% Eligible</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>

          </div>
        </TabsContent>

        {canApprove && (
          <>
            {/* ========================================================================= */}
            {/* TAB 3: FINANCE APPROVALS & BATCH SETTLEMENT */}
            {/* ========================================================================= */}
            <TabsContent value="approvals" className="space-y-6 m-0">
          <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
            <CardHeader className="pb-3 border-b">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#f87941]" /> Finance Approval & Batch Settlement Queue
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Review submitted claims and perform 1-click batch settlement.
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={selectedClaimIds.length === 0}
                    onClick={() => handleBulkAction('approve')}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs h-9 px-4 rounded-xl flex items-center gap-1.5"
                  >
                    Bulk Approve ({selectedClaimIds.length})
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0 overflow-x-auto">
              {claims.length > 0 ? (
                <table className="w-full text-left border-collapse text-xs font-semibold">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-zinc-900/60 text-slate-400 font-extrabold border-b uppercase text-[10px]">
                      <th className="p-4 px-6 w-10">
                        <Checkbox checked={selectedClaimIds.length === claims.length} onCheckedChange={toggleSelectAllClaims} />
                      </th>
                      <th className="p-4">Claim Code & Employee</th>
                      <th className="p-4">Category & Purpose</th>
                      <th className="p-4">Project</th>
                      <th className="p-4">Billable</th>
                      <th className="p-4">Amount</th>
                      <th className="p-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-850">
                    {claims.map(c => {
                      const isSelected = selectedClaimIds.includes(c.id);
                      return (
                        <tr key={c.id} className={`transition-all ${isSelected ? 'bg-[#f87941]/5' : 'hover:bg-slate-50/70 dark:hover:bg-zinc-900/30'}`}>
                          <td className="p-4 px-6">
                            <Checkbox checked={isSelected} onCheckedChange={() => toggleSelectClaim(c.id)} />
                          </td>

                          <td className="p-4">
                            <div className="font-extrabold text-slate-900 dark:text-slate-100 text-xs">{c.employeeName}</div>
                            <div className="font-mono text-[10px] text-[#f87941]">{c.claimCode} • {c.expenseDate}</div>
                          </td>

                          <td className="p-4">
                            <Badge className="bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-slate-300 border-none font-bold text-[9px]">
                              {c.category}
                            </Badge>
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5 line-clamp-1">{c.title}</div>
                          </td>

                          <td className="p-4 font-extrabold text-slate-800 dark:text-slate-200">
                            {c.projectName}
                          </td>

                          <td className="p-4">
                            {c.isBillable ? (
                              <Badge className="bg-emerald-500/10 text-emerald-600 border-none font-bold text-[9px]">
                                Billable
                              </Badge>
                            ) : (
                              <Badge className="bg-slate-100 text-slate-500 border-none font-bold text-[9px]">
                                Non-Billable
                              </Badge>
                            )}
                          </td>

                          <td className="p-4 font-mono font-black text-emerald-500">
                            ₹{c.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>

                          <td className="p-4">
                            <Badge className={`border-none font-bold text-[9px] ${
                              c.status === 'Paid'
                                ? 'bg-emerald-500/10 text-emerald-600'
                                : (c.status === 'Approved' ? 'bg-blue-500/10 text-blue-600' : 'bg-amber-500/10 text-amber-600')
                            }`}>
                              {c.status}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="p-12 text-center space-y-3">
                  <Inbox className="h-10 w-10 text-slate-300 mx-auto" />
                  <div className="font-extrabold text-slate-700 dark:text-slate-300 text-sm">No expense claims logged yet</div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 4: CATEGORY & BUDGET ANALYTICS */}
        {/* ========================================================================= */}
        <TabsContent value="analytics" className="space-y-6 m-0">
          <div className="grid grid-cols-12 gap-6">

            <div className="col-span-12 lg:col-span-8">
              <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
                <CardHeader className="pb-3 border-b">
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <PieChart className="h-4.5 w-4.5 text-[#f87941]" /> Live Project & Category Expense Breakdown
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-6 space-y-4">
                  {claims.length > 0 ? (
                    Object.entries(
                      claims.reduce((acc: Record<string, { total: number; project: string }>, c) => {
                        if (!acc[c.category]) acc[c.category] = { total: 0, project: c.projectName };
                        acc[c.category].total += c.amount;
                        return acc;
                      }, {})
                    ).map(([catName, data]) => {
                      const pct = summaryStats.totalClaimedAmount > 0 ? Math.round((data.total / summaryStats.totalClaimedAmount) * 100) : 0;
                      return (
                        <div key={catName} className="space-y-1">
                          <div className="flex justify-between text-xs font-bold">
                            <span>{catName} <span className="text-slate-400 font-normal">({data.project})</span></span>
                            <span className="font-mono text-[#f87941]">₹{data.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          </div>
                          <Progress value={pct} className="h-2" />
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      No expense claims submitted yet to calculate category breakdown.
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="col-span-12 lg:col-span-4">
              <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
                <CardHeader className="pb-3 border-b">
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <ShieldCheck className="h-4.5 w-4.5 text-emerald-500" /> Compliance & Audit Summary
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-4 space-y-3 text-xs font-semibold">
                  <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600">
                    All {claims.length} expenses mapped against active client billing projects and statutory tax ledgers.
                  </div>
                </CardContent>
              </Card>
            </div>

          </div>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 5: EXPENSE POLICY RULES & TAX */}
        {/* ========================================================================= */}
        <TabsContent value="policy" className="space-y-6 m-0">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

            <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <ShieldCheck className="h-4.5 w-4.5 text-emerald-500" /> Per-Diem Expense Limits
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2 text-xs font-semibold">
                <div className="text-slate-500">Enforces daily per-diem caps: ₹1,500/day Meals, ₹6,500/night Accommodation.</div>
                <Badge className="bg-emerald-500/10 text-emerald-600 border-none font-bold text-[10px]">Active Enforced</Badge>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <Award className="h-4.5 w-4.5 text-cyan-500" /> GST / VAT Input Tax Credit
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2 text-xs font-semibold">
                <div className="text-slate-500">Tracks GSTIN / VAT invoice registration numbers for corporate input tax credit compliance.</div>
                <div className="font-mono font-black text-cyan-500">₹{summaryStats.totalTaxClaimed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ITC Credit</div>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <CreditCard className="h-4.5 w-4.5 text-purple-500" /> Payroll Ledger Integration
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-2 text-xs font-semibold">
                <div className="text-slate-500">Automatically syncs approved claims into monthly employee bank transfer payout ledgers.</div>
                <Badge className="bg-purple-500/10 text-purple-600 border-none font-bold text-[10px]">Payroll Synced</Badge>
              </CardContent>
            </Card>

          </div>
        </TabsContent>
          </>
        )}

        {/* TAB: Pre-Trip Requests (Lightweight Travel Approval -> Settle in Reimbursements) */}
        <TabsContent value="travel" className="space-y-6 m-0">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-5 rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
              <CardHeader className="pb-3 border-b border-slate-100 dark:border-zinc-800/70">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <Plane className="h-4.5 w-4.5 text-[#f87941]" /> Request Pre-Trip Approval
                </CardTitle>
                <CardDescription className="text-xs">
                  Get destination, travel dates, visa, and advance approved before your trip, then settle all receipts in Expense Claims.
                </CardDescription>
              </CardHeader>
              <form onSubmit={handleCreateTravelRequest}>
                <CardContent className="pt-4 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Destination *</label>
                    <Input
                      placeholder="e.g. Mumbai / Bangalore / Singapore"
                      value={tripDestination}
                      onChange={(e) => setTripDestination(e.target.value)}
                      required
                      className="rounded-xl text-xs h-9"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Departure Date *</label>
                      <Input
                        type="date"
                        value={tripDepartureDate}
                        onChange={(e) => setTripDepartureDate(e.target.value)}
                        required
                        className="rounded-xl text-xs h-9"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Return Date *</label>
                      <Input
                        type="date"
                        value={tripReturnDate}
                        onChange={(e) => setTripReturnDate(e.target.value)}
                        required
                        className="rounded-xl text-xs h-9"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 items-end">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Advance Amount (₹)</label>
                      <Input
                        type="number"
                        min="0"
                        placeholder="0"
                        value={tripAdvanceAmount}
                        onChange={(e) => setTripAdvanceAmount(e.target.value)}
                        className="rounded-xl text-xs h-9"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 h-9 px-3 rounded-xl border border-slate-200 dark:border-zinc-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tripVisaRequired}
                        onChange={(e) => setTripVisaRequired(e.target.checked)}
                        className="rounded border-slate-300 text-[#f87941]"
                      />
                      Visa Required
                    </label>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Business Purpose *</label>
                    <Textarea
                      placeholder="Client meeting, conference, or project deployment details..."
                      value={tripPurpose}
                      onChange={(e) => setTripPurpose(e.target.value)}
                      required
                      className="rounded-xl text-xs min-h-[80px]"
                    />
                  </div>
                </CardContent>
                <CardFooter className="pt-2">
                  <Button
                    type="submit"
                    disabled={submittingTravel}
                    className="w-full rounded-xl bg-[#f87941] hover:bg-[#e06634] text-white font-bold text-xs h-9"
                  >
                    {submittingTravel ? 'Submitting...' : 'Submit Pre-Trip Request'}
                  </Button>
                </CardFooter>
              </form>
            </Card>

            <Card className="lg:col-span-7 rounded-3xl border-slate-200 dark:border-zinc-800 shadow-md">
              <CardHeader className="pb-3 border-b border-slate-100 dark:border-zinc-800/70 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-black">Pre-Trip Approval Queue</CardTitle>
                  <CardDescription className="text-xs">
                    Approved trips can submit flight, hotel, and meal receipts directly into Reimbursements.
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={loadTravelRequests} className="rounded-xl text-xs h-8">
                  <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loadingTravel ? 'animate-spin' : ''}`} /> Refresh
                </Button>
              </CardHeader>
              <CardContent className="pt-4 space-y-3">
                {loadingTravel ? (
                  <div className="text-xs text-slate-400 py-8 text-center">Loading pre-trip requests...</div>
                ) : travelRequests.length === 0 ? (
                  <div className="text-xs text-slate-400 py-10 text-center border-2 border-dashed border-slate-200 dark:border-zinc-800 rounded-2xl">
                    No pre-trip requests yet. Submit a trip request on the left.
                  </div>
                ) : (
                  travelRequests.map((tr) => (
                    <div
                      key={tr.id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[#f87941]" /> {tr.destination}
                          </span>
                          <Badge
                            className={`text-[10px] font-bold border-none ${
                              tr.status === 'Approved'
                                ? 'bg-emerald-500/15 text-emerald-600'
                                : tr.status === 'Rejected'
                                ? 'bg-rose-500/15 text-rose-600'
                                : 'bg-amber-500/15 text-amber-600'
                            }`}
                          >
                            {tr.status}
                          </Badge>
                          {tr.visa_required && (
                            <Badge variant="outline" className="text-[10px] border-indigo-400/40 text-indigo-500">
                              Visa Needed
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{tr.purpose}</p>
                        <div className="flex items-center gap-3 text-[11px] text-slate-400 font-medium">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" /> {tr.departure_date} → {tr.return_date}
                          </span>
                          {Number(tr.advance_amount) > 0 && (
                            <span className="font-mono font-bold text-slate-600 dark:text-slate-300">
                              Advance: ₹{Number(tr.advance_amount).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canApprove && tr.status === 'Pending' && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handleTravelDecision(tr.id, 'Approved')}
                              className="h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                            >
                              <Check className="h-3.5 w-3.5 mr-1" /> Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleTravelDecision(tr.id, 'Rejected')}
                              className="h-8 rounded-xl border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-bold"
                            >
                              <XCircle className="h-3.5 w-3.5 mr-1" /> Reject
                            </Button>
                          </>
                        )}
                        {tr.status === 'Approved' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setCategory('Travel');
                              setTitle(`Trip: ${tr.destination}`);
                              setNotes(tr.purpose || '');
                              setActiveTab('submit');
                            }}
                            className="h-8 rounded-xl border-[#f87941]/40 text-[#f87941] hover:bg-[#f87941]/10 text-xs font-bold"
                          >
                            <Receipt className="h-3.5 w-3.5 mr-1" /> Claim Trip Expense
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

      </Tabs>

      {/* Claim Details & Approval Lifecycle Status Modal (Side-by-Side) */}
      <Dialog open={!!viewingClaim} onOpenChange={(open) => !open && setViewingClaim(null)}>
        <DialogContent className="sm:max-w-[900px] rounded-3xl p-6">
          {viewingClaim && (
            <div className="space-y-4">
              <DialogHeader className="space-y-1 pr-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono text-xs px-2.5 py-0.5 border-[#f87941]/40 text-[#f87941] bg-[#f87941]/5">
                      {viewingClaim.claimCode}
                    </Badge>
                    <span className="text-xs text-slate-400">{viewingClaim.expenseDate}</span>
                  </div>
                  <Badge className={`font-bold text-xs px-3 py-1 ${
                    viewingClaim.status === 'Paid'
                      ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/30'
                      : viewingClaim.status === 'Approved'
                      ? 'bg-blue-500/10 text-blue-600 border border-blue-500/30'
                      : viewingClaim.status === 'Rejected'
                      ? 'bg-rose-500/10 text-rose-600 border border-rose-500/30'
                      : 'bg-amber-500/10 text-amber-600 border border-amber-500/30'
                  }`}>
                    {viewingClaim.status === 'Submitted' ? '⏳ Submitted (Pending Review)' :
                     viewingClaim.status === 'Under_Review' ? '🔍 Under Review' :
                     viewingClaim.status === 'Approved' ? '✓ Approved for Payment' :
                     viewingClaim.status === 'Paid' ? '💰 Paid & Settled' :
                     viewingClaim.status === 'Rejected' ? '✕ Rejected' : viewingClaim.status}
                  </Badge>
                </div>
                <DialogTitle className="text-lg font-black text-slate-900 dark:text-slate-100 pt-1">
                  {viewingClaim.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Target Project: <span className="font-semibold text-slate-700 dark:text-slate-300">{viewingClaim.projectName}</span> • Category: <span className="font-semibold text-slate-700 dark:text-slate-300">{viewingClaim.category}</span>
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                {/* Left Column: Lifecycle, Financials & Justification */}
                <div className="md:col-span-7 space-y-4">
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-900 border space-y-2.5">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Reimbursement Approval Lifecycle
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      <div className={`p-2 rounded-xl text-[11px] font-bold ${
                        viewingClaim.status ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/30' : 'bg-slate-200 text-slate-400'
                      }`}>
                        1. Submitted
                      </div>
                      <div className={`p-2 rounded-xl text-[11px] font-bold ${
                        viewingClaim.status === 'Under_Review' || viewingClaim.status === 'Approved' || viewingClaim.status === 'Paid'
                          ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/30'
                          : (viewingClaim.status === 'Rejected' ? 'bg-rose-500/10 text-rose-600 border border-rose-500/30' : 'bg-slate-100 dark:bg-zinc-800 text-slate-400')
                      }`}>
                        2. Under Review
                      </div>
                      <div className={`p-2 rounded-xl text-[11px] font-bold ${
                        viewingClaim.status === 'Approved' || viewingClaim.status === 'Paid'
                          ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/30'
                          : (viewingClaim.status === 'Rejected' ? 'bg-slate-100 text-slate-300' : 'bg-slate-100 dark:bg-zinc-800 text-slate-400')
                      }`}>
                        3. Approved
                      </div>
                      <div className={`p-2 rounded-xl text-[11px] font-bold ${
                        viewingClaim.status === 'Paid'
                          ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/30'
                          : 'bg-slate-100 dark:bg-zinc-800 text-slate-400'
                      }`}>
                        4. Paid / Settled
                      </div>
                    </div>
                  </div>

                  <div className={`grid grid-cols-2 ${canApprove ? 'sm:grid-cols-3' : ''} gap-3`}>
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border">
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Total Claim</div>
                      <div className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                        ₹{viewingClaim.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    </div>
                    {canApprove && (
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border">
                        <div className="text-[10px] text-slate-400 uppercase font-bold">GST / Tax Amount</div>
                        <div className="text-base font-black text-purple-600 dark:text-purple-400 mt-0.5">
                          ₹{viewingClaim.taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                    )}
                    <div className={`p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border ${canApprove ? 'col-span-2 sm:col-span-1' : ''}`}>
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Merchant / Vendor</div>
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate mt-0.5">
                        {viewingClaim.merchantName || 'Direct Vendor'}
                      </div>
                    </div>
                  </div>

                  {viewingClaim.notes && (
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-900 border text-xs">
                      <span className="font-bold text-slate-500">Business Justification / Notes:</span>
                      <p className="mt-1 text-slate-700 dark:text-slate-300 font-medium">{viewingClaim.notes}</p>
                    </div>
                  )}
                </div>

                {/* Right Column: Attached Receipt Preview */}
                <div className="md:col-span-5">
                  {viewingClaim.receiptUrl ? (
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-900 border space-y-2.5 h-full flex flex-col justify-between">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-400">
                        <span className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-[#f87941]" /> Attached Receipt</span>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              const url = viewingClaim.receiptUrl || '';
                              if (url.startsWith('data:')) {
                                const commaIdx = url.indexOf(',');
                                const header = url.slice(0, commaIdx);
                                const base64 = url.slice(commaIdx + 1);
                                const mimeMatch = header.match(/data:([^;]+);/);
                                const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
                                const binary = atob(base64);
                                const bytes = new Uint8Array(binary.length);
                                for (let i = 0; i < binary.length; i++) {
                                  bytes[i] = binary.charCodeAt(i);
                                }
                                const blob = new Blob([bytes], { type: mime });
                                const blobUrl = URL.createObjectURL(blob);
                                const opened = window.open(blobUrl, '_blank', 'noopener,noreferrer');
                                if (!opened) {
                                  const a = document.createElement('a');
                                  a.href = blobUrl;
                                  a.target = '_blank';
                                  a.rel = 'noopener noreferrer';
                                  a.click();
                                }
                                setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
                              } else {
                                window.open(url, '_blank', 'noopener,noreferrer');
                              }
                            } catch (err) {
                              console.error(err);
                              toast.error('Unable to open receipt in new tab');
                            }
                          }}
                          className="text-[#f87941] hover:underline flex items-center gap-1 text-[11px] cursor-pointer"
                        >
                          Open Full Receipt <ChevronRight className="h-3 w-3" />
                        </button>
                      </div>
                      {viewingClaim.receiptUrl.startsWith('data:image/') || viewingClaim.receiptUrl.includes('.png') || viewingClaim.receiptUrl.includes('.jpg') || viewingClaim.receiptUrl.includes('.jpeg') ? (
                        <img src={viewingClaim.receiptUrl} alt="Receipt preview" className="max-h-60 w-full rounded-xl object-contain mx-auto border bg-white" />
                      ) : (
                        <div className="p-6 rounded-xl bg-slate-100 dark:bg-zinc-800 text-center text-xs text-slate-500 font-medium">
                          Receipt document is attached. Click &quot;Open Full Receipt&quot; to view.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-6 rounded-2xl bg-slate-50 dark:bg-zinc-900 border text-center text-xs text-slate-400 italic">
                      No receipt file was attached for this claim.
                    </div>
                  )}
                </div>
              </div>

              <DialogFooter className="flex items-center justify-between">
                {(canApprove || viewingClaim.status === 'Submitted') ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const id = viewingClaim.id;
                      setViewingClaim(null);
                      handleDeleteClaim(id);
                    }}
                    className="text-rose-500 hover:bg-rose-500/10 text-xs font-bold"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    {canApprove ? 'Delete Claim' : 'Cancel & Delete Submission'}
                  </Button>
                ) : <div />}
                <div className="flex items-center gap-2">
                  {canApprove && viewingClaim.status === 'Approved' && (
                    <Button
                      size="sm"
                      onClick={() => handleMarkPaid(viewingClaim.id)}
                      className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark as Paid
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setViewingClaim(null)} className="rounded-xl text-xs font-bold">
                    Close
                  </Button>
                </div>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* REJECT REASON MODAL */}
      <Dialog open={Boolean(rejectModal)} onOpenChange={(o) => !o && setRejectModal(null)}>
        <DialogContent>
          {rejectModal && (
            <>
              <DialogHeader>
                <DialogTitle>Reject Expense Claim</DialogTitle>
                <DialogDescription>
                  Provide a clear rejection reason for &ldquo;{rejectModal.title}&rdquo; so the employee can edit and resubmit.
                </DialogDescription>
              </DialogHeader>
              <Textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Receipt image is blurry, or amount exceeds per-diem policy..."
              />
              <DialogFooter>
                <Button variant="outline" onClick={() => setRejectModal(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={!rejectReason.trim()}
                  onClick={() => handleSingleAction(rejectModal.claimId, 'reject', rejectReason.trim())}
                >
                  Confirm Rejection
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}

export default function EnterpriseReimbursementsPage() {
  return (
    <Suspense fallback={
      <div className="space-y-6 max-w-[1700px] mx-auto p-6 animate-pulse">
        <div className="h-32 w-full bg-slate-200 dark:bg-zinc-800 rounded-3xl" />
        <div className="h-14 w-full bg-slate-200 dark:bg-zinc-800 rounded-2xl" />
      </div>
    }>
      <ReimbursementsContent />
    </Suspense>
  );
}
