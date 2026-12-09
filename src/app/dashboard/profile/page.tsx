// @ts-nocheck
'use client';

import { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { 
  User as UserIcon, 
  Mail, 
  Phone, 
  Calendar, 
  Briefcase, 
  Building2, 
  IdCard, 
  Activity, 
  ShieldCheck, 
  IndianRupee, 
  Nfc,
  Sparkles,
  BookOpen,
  Camera,
  Loader2,
  UploadCloud,
  FileImage,
  Shield,
  Heart,
  Landmark,
  ShieldAlert,
  Users,
  Pencil,
  Plus,
  Trash2,
  FolderKanban,
  Laptop,
  GraduationCap,
  Award,
  Stethoscope,
  UserCheck
} from 'lucide-react';
import { ProfileSkeleton } from '@/components/ui/dashboard-skeleton';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { StatusBadge } from '@/components/ui/status-badge';
import { PageHeader } from '@/components/ui/page-header';
import { FileUploader } from '@/components/ui/file-uploader';
import { getStoredSessionToken } from '@/lib/client-session';
import { toast } from 'sonner';

interface EmployeeProfile {
  id: number;
  userId: number;
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  position: string;
  department: string;
  joinDate: string;
  dateOfBirth: string | null;
  status: string;
  salary: number | null;
  skills: any;
  nfcCardId: string | null;
  avatarUrl: string | null;
  employmentType: string | null;
  hourlyRate: number | null;
  ctc: number | null;
  pfNumber: string | null;
  uanNumber: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  ifscCode: string | null;
  managerId: string | null;
  maritalStatus: string | null;
  bloodGroup: string | null;
  nationality: string | null;
  panNumber: string | null;
  aadhaarNumber: string | null;
  emergencyContactName: string | null;
  emergencyContactRelationship: string | null;
  emergencyContactPhone: string | null;
  emergencyContactAddress: string | null;
  gender: string | null;
  role: string;
}

export default function ProfilePage() {
  const [employee, setEmployee] = useState<EmployeeProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Additional Read-Only & Self-Service State
  const [empRecordId, setEmpRecordId] = useState<number | null>(null);
  const [reportingManager, setReportingManager] = useState<{ name: string; designation?: string | null; email?: string | null } | null>(null);
  const [assignedProjects, setAssignedProjects] = useState<any[]>([]);
  const [medicalInfo, setMedicalInfo] = useState<any>(null);
  const [assetsList, setAssetsList] = useState<any[]>([]);
  const [skillsList, setSkillsList] = useState<any[]>([]);
  const [educationList, setEducationList] = useState<any[]>([]);
  const [experienceList, setExperienceList] = useState<any[]>([]);
  const [dependentsList, setDependentsList] = useState<any[]>([]);

  // Modals for Self-Service Editing
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editPhone, setEditPhone] = useState('');
  const [editEmergName, setEditEmergName] = useState('');
  const [editEmergRel, setEditEmergRel] = useState('');
  const [editEmergPhone, setEditEmergPhone] = useState('');
  const [editEmergAddr, setEditEmergAddr] = useState('');

  const [skillModalOpen, setSkillModalOpen] = useState(false);
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCategory, setNewSkillCategory] = useState('Technical');
  const [newSkillLevel, setNewSkillLevel] = useState('intermediate');

  const [eduModalOpen, setEduModalOpen] = useState(false);
  const [newEduInst, setNewEduInst] = useState('');
  const [newEduDegree, setNewEduDegree] = useState('');
  const [newEduField, setNewEduField] = useState('');
  const [newEduStart, setNewEduStart] = useState('');
  const [newEduEnd, setNewEduEnd] = useState('');

  const [expModalOpen, setExpModalOpen] = useState(false);
  const [newExpCompany, setNewExpCompany] = useState('');
  const [newExpRole, setNewExpRole] = useState('');
  const [newExpStart, setNewExpStart] = useState('');
  const [newExpEnd, setNewExpEnd] = useState('');

  const [depModalOpen, setDepModalOpen] = useState(false);
  const [newDepName, setNewDepName] = useState('');
  const [newDepRel, setNewDepRel] = useState('');
  const [newDepPhone, setNewDepPhone] = useState('');
  const [newDepDob, setNewDepDob] = useState('');

  const getAvatarUrl = (url: string | null) => {
    if (!url) return '';
    if (url.startsWith('/api/')) {
      const token = typeof window !== 'undefined' ? localStorage.getItem('session_token') : null;
      return token ? `${url}&token=${encodeURIComponent(token)}` : url;
    }
    return url;
  };

  useEffect(() => {
    fetchEmployeeProfile();
  }, []);

  const fetchEmployeeProfile = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = getStoredSessionToken();
      if (!token) {
        setError('Authentication session not found');
        return;
      }

      const authHeaders = { Authorization: `Bearer ${token}` };

      // 1. Fetch current user metadata & self profile metadata
      const [userResponse, selfRes] = await Promise.all([
        fetch('/api/auth/me', { headers: authHeaders }),
        fetch('/api/profile/self', { headers: authHeaders }).catch(() => null),
      ]);

      if (!userResponse.ok) {
        setError('Failed to load active user account info');
        return;
      }

      const userData = await userResponse.json();
      const user = userData.user;
      if (!user) {
        setError('Could not extract active profile from session');
        return;
      }

      const selfJson = selfRes?.ok ? await selfRes.json() : null;
      const resolvedEmpId = Number(selfJson?.employeeRecordId || user.employeeRecordId || 0) || null;
      setEmpRecordId(resolvedEmpId);
      setReportingManager(selfJson?.reportingManager || null);
      setAssignedProjects(Array.isArray(selfJson?.assignedProjects) ? selfJson.assignedProjects : []);

      if (resolvedEmpId) {
        const [medRes, assetRes, skillRes, eduRes, expRes, depRes] = await Promise.all([
          fetch(`/api/employees/${resolvedEmpId}/medical`, { headers: authHeaders }).catch(() => null),
          fetch(`/api/employees/${resolvedEmpId}/assets`, { headers: authHeaders }).catch(() => null),
          fetch(`/api/employees/${resolvedEmpId}/skills`, { headers: authHeaders }).catch(() => null),
          fetch(`/api/employees/${resolvedEmpId}/education`, { headers: authHeaders }).catch(() => null),
          fetch(`/api/employees/${resolvedEmpId}/experience`, { headers: authHeaders }).catch(() => null),
          fetch(`/api/employees/${resolvedEmpId}/dependents`, { headers: authHeaders }).catch(() => null),
        ]);

        if (medRes?.ok) setMedicalInfo(await medRes.json());
        if (assetRes?.ok) {
          const a = await assetRes.json();
          setAssetsList(Array.isArray(a) ? a : a?.data || []);
        }
        if (skillRes?.ok) {
          const s = await skillRes.json();
          setSkillsList(Array.isArray(s) ? s : s?.data || []);
        }
        if (eduRes?.ok) {
          const e = await eduRes.json();
          setEducationList(Array.isArray(e) ? e : e?.data || []);
        }
        if (expRes?.ok) {
          const x = await expRes.json();
          setExperienceList(Array.isArray(x) ? x : x?.data || []);
        }
        if (depRes?.ok) {
          const d = await depRes.json();
          setDependentsList(Array.isArray(d) ? d : d?.data || []);
        }
      }

      // 2. Map all unified user & employee details dynamically
      setEmployee({
        id: user.employeeRecordId || user.id,
        userId: user.id,
        employeeId: user.employeeId || `USR-${String(user.id).padStart(4, '0')}`,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: selfJson?.phone ?? user.phone ?? null,
        position: user.designation || (user.role === 'super_admin' ? 'Super Admin' : user.role === 'admin' ? 'Administrator' : 'Staff Member'),
        department: user.department || 'Administration',
        joinDate: user.dateOfJoining || user.createdAt || new Date().toISOString(),
        dateOfBirth: user.dateOfBirth || null,
        status: user.status || 'active',
        salary: user.salary || null,
        skills: user.skills || [],
        nfcCardId: user.nfcCardId || null,
        avatarUrl: user.avatarUrl || null,
        employmentType: user.employmentType || null,
        hourlyRate: user.hourlyRate || null,
        ctc: user.ctc || null,
        pfNumber: user.pfNumber || null,
        uanNumber: user.uanNumber || null,
        bankName: user.bankName || null,
        bankAccountNumber: user.bankAccountNumber || null,
        ifscCode: user.ifscCode || null,
        managerId: user.managerId || null,
        maritalStatus: user.maritalStatus || null,
        bloodGroup: user.bloodGroup || null,
        nationality: user.nationality || null,
        panNumber: user.panNumber || null,
        aadhaarNumber: user.aadhaarNumber || null,
        emergencyContactName: selfJson?.emergencyContact?.name ?? user.emergencyContactName ?? null,
        emergencyContactRelationship: selfJson?.emergencyContact?.relationship ?? user.emergencyContactRelationship ?? null,
        emergencyContactPhone: selfJson?.emergencyContact?.phone ?? user.emergencyContactPhone ?? null,
        emergencyContactAddress: selfJson?.emergencyContact?.address ?? user.emergencyContactAddress ?? null,
        gender: user.gender || null,
        role: user.role,
      });
    } catch (error) {
      console.error('Error fetching dynamic profile:', error);
      setError('An unexpected error occurred while loading your profile');
    } finally {
      setLoading(false);
    }
  };

  const getAuthHeaders = () => {
    const token = getStoredSessionToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const openContactEditor = () => {
    if (!employee) return;
    setEditPhone(employee.phone || '');
    setEditEmergName(employee.emergencyContactName || '');
    setEditEmergRel(employee.emergencyContactRelationship || '');
    setEditEmergPhone(employee.emergencyContactPhone || '');
    setEditEmergAddr(employee.emergencyContactAddress || '');
    setContactModalOpen(true);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/profile/self', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          phone: editPhone.trim(),
          emergencyContactName: editEmergName.trim(),
          emergencyContactRelationship: editEmergRel.trim(),
          emergencyContactPhone: editEmergPhone.trim(),
          emergencyContactAddress: editEmergAddr.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to update contact details');
      toast.success('Contact and emergency details updated');
      setContactModalOpen(false);
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Update failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empRecordId || !newSkillName.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/employees/${empRecordId}/skills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          skillName: newSkillName.trim(),
          category: newSkillCategory,
          proficiencyLevel: newSkillLevel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to add skill');
      toast.success('Skill added');
      setSkillModalOpen(false);
      setNewSkillName('');
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add skill');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSkill = async (skillId: number) => {
    if (!empRecordId) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/employees/${empRecordId}/skills?skillId=${skillId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to remove skill');
      toast.success('Skill removed');
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove skill');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddEducation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empRecordId || !newEduInst.trim() || !newEduDegree.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/employees/${empRecordId}/education`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          institution: newEduInst.trim(),
          degree: newEduDegree.trim(),
          fieldOfStudy: newEduField.trim() || null,
          startDate: newEduStart || null,
          endDate: newEduEnd || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to add education');
      toast.success('Education record added');
      setEduModalOpen(false);
      setNewEduInst('');
      setNewEduDegree('');
      setNewEduField('');
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add education');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEducation = async (id: number) => {
    if (!empRecordId) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/employees/${empRecordId}/education?id=${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to remove education');
      toast.success('Education removed');
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove education');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddExperience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empRecordId || !newExpCompany.trim() || !newExpRole.trim() || !newExpStart) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/employees/${empRecordId}/experience`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          companyName: newExpCompany.trim(),
          designation: newExpRole.trim(),
          startDate: newExpStart,
          endDate: newExpEnd || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to add experience');
      toast.success('Experience added');
      setExpModalOpen(false);
      setNewExpCompany('');
      setNewExpRole('');
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add experience');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteExperience = async (id: number) => {
    if (!empRecordId) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/employees/${empRecordId}/experience?id=${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to remove experience');
      toast.success('Experience removed');
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove experience');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddDependent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empRecordId || !newDepName.trim() || !newDepRel.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/employees/${empRecordId}/dependents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          name: newDepName.trim(),
          relationship: newDepRel.trim(),
          phone: newDepPhone.trim() || null,
          dateOfBirth: newDepDob || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || 'Failed to add dependent');
      toast.success('Dependent added');
      setDepModalOpen(false);
      setNewDepName('');
      setNewDepRel('');
      setNewDepPhone('');
      setNewDepDob('');
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add dependent');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDependent = async (id: number) => {
    if (!empRecordId) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/employees/${empRecordId}/dependents?id=${id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Failed to remove dependent');
      toast.success('Dependent removed');
      await fetchEmployeeProfile();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove dependent');
    } finally {
      setSubmitting(false);
    }
  };



  if (loading) {
    return <ProfileSkeleton />;
  }

  if (error || !employee) {
    return (
      <div className="space-y-6">
        <PageHeader 
          title="My Profile" 
          description="View your personal and organization employment information" 
          breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Profile' }]}
        />
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="pt-6">
            <div className="text-center py-8">
              <p className="text-sm text-destructive font-semibold">{error || 'Unable to load profile data'}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Parse skills safely & clean up database-specific internal tokens (e.g. '__gender:male')
  const rawSkills = employee.skills 
    ? (typeof employee.skills === 'string' ? JSON.parse(employee.skills) : employee.skills) 
    : [];
  
  const parsedSkills = Array.isArray(rawSkills) 
    ? rawSkills.filter((skill: string) => typeof skill === 'string' && !skill.startsWith('__'))
    : [];

  const userRole = String(employee.role).toLowerCase().replace(/[\s_-]+/g, '');
  const isEmployeeOrAbove = [
    'superadmin', 'admin', 'manager', 'employee', 'hr_executive', 'finance', 'project_manager', 'hr_manager', 'viewer'
  ].includes(userRole);

  const getInitials = () => {
    const first = employee.firstName?.[0]?.toUpperCase() || '?';
    const last = employee.lastName?.[0]?.toUpperCase() || '?';
    return `${first}${last}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader 
        title="My Profile" 
        description="View your personal information, employment records, and upload profile photos" 
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Profile' }]}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Profile Card & Avatar Uploader */}
        <div className="lg:col-span-1 space-y-6">
          <Card className="relative overflow-hidden border bg-gradient-to-br from-card to-accent/20">
            <div className="absolute top-0 right-0 p-4 opacity-15">
              <Nfc className="h-24 w-24 text-primary" />
            </div>
            <CardHeader className="pb-4">
              <div className="flex justify-between items-start">
                <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 flex gap-1 items-center py-1">
                  <ShieldCheck className="h-3 w-3" />
                  Verified Profile
                </Badge>
                <StatusBadge status={employee.status} />
              </div>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center pb-6">
              <div className="relative">
                <div className="h-24 w-24 rounded-full overflow-hidden border-2 border-primary bg-primary/10 flex items-center justify-center text-primary-foreground text-2xl font-bold font-mono">
                  {employee.avatarUrl ? (
                    <img 
                      src={getAvatarUrl(employee.avatarUrl)} 
                      alt={`${employee.firstName}'s Avatar`}
                      className="h-full w-full object-cover" 
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <span>{getInitials()}</span>
                  )}
                </div>
              </div>

              <h3 className="text-lg font-bold text-foreground mt-3">{employee.firstName} {employee.lastName}</h3>
              <p className="text-xs text-muted-foreground font-medium capitalize mt-1">{employee.position}</p>
              <p className="text-[10px] text-primary/80 font-mono mt-0.5">{employee.department} Dept.</p>

              <div className="mt-4 w-full text-left">
                <FileUploader
                  kind="avatar"
                  moduleName="profile"
                  entityType="employee"
                  entityId={employee.id.toString()}
                  accessLevel="public"
                  enableCrop={true}
                  value={employee.avatarUrl || ''}
                  onChange={async (newUrl) => {
                    if (!newUrl) {
                      const token = localStorage.getItem('session_token');
                      const updateRes = await fetch('/api/auth/me', {
                        method: 'PUT',
                        headers: {
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${token}`,
                        },
                        body: JSON.stringify({ avatarUrl: null }),
                      });
                      if (updateRes.ok) {
                        setEmployee((prev) => prev ? { ...prev, avatarUrl: null } : null);
                        window.dispatchEvent(new Event('user-updated'));
                        toast.success('Profile picture removed successfully');
                      }
                      return;
                    }
                    
                    const token = localStorage.getItem('session_token');
                    const updateRes = await fetch('/api/auth/me', {
                      method: 'PUT',
                      headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`,
                      },
                      body: JSON.stringify({ avatarUrl: newUrl }),
                    });

                    if (!updateRes.ok) {
                      const errData = await updateRes.json();
                      toast.error(errData.error || 'Failed to save updated avatar reference');
                      return;
                    }

                    setEmployee((prev) => prev ? { ...prev, avatarUrl: newUrl } : null);
                    window.dispatchEvent(new Event('user-updated'));
                    toast.success('Profile picture updated successfully!');
                  }}
                />
              </div>

              <span className="w-full h-px bg-muted my-5" />

              <div className="w-full space-y-3.5 text-left">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                    <IdCard className="h-3.5 w-3.5" /> Registry ID
                  </span>
                  <span className="font-mono font-bold text-foreground">{employee.employeeId}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                    <Nfc className="h-3.5 w-3.5" /> NFC Card Badge
                  </span>
                  <span className="font-mono text-foreground font-semibold">{employee.nfcCardId || 'Not registered'}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                    <Calendar className="h-3.5 w-3.5" /> Join Date
                  </span>
                  <span className="font-medium text-foreground">
                    {new Date(employee.joinDate).toLocaleDateString('en-US', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric'
                    })}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Dynamic Skills List Card */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-primary" />
                Professional Skills
              </CardTitle>
              <CardDescription>Verified workspace competencies</CardDescription>
            </CardHeader>
            <CardContent>
              {parsedSkills.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">No skills documented in record</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {parsedSkills.map((skill: string, idx: number) => (
                    <Badge key={idx} variant="secondary" className="text-[10px] font-medium bg-muted/60 hover:bg-muted text-foreground py-0.5 px-2 rounded-md">
                      {skill}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Detailed Personal & Payroll Sheets */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card 1: Contact Details */}
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <UserIcon className="h-4 w-4 text-primary" />
                  Contact &amp; Personal Information
                </CardTitle>
                <CardDescription>Personal details and active communication channels</CardDescription>
              </div>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={openContactEditor}>
                <Pencil className="h-3.5 w-3.5" />
                Edit Phone &amp; Emergency
              </Button>
            </CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <Mail className="h-3 w-3 text-muted-foreground/80" /> Email Address
                </Label>
                <p className="text-sm font-medium text-foreground">{employee.email}</p>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <Phone className="h-3 w-3 text-muted-foreground/80" /> Contact Phone
                </Label>
                <p className="text-sm font-medium text-foreground">{employee.phone || 'No phone number registered'}</p>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <Calendar className="h-3 w-3 text-muted-foreground/80" /> Date of Birth
                </Label>
                <p className="text-sm font-medium text-foreground">
                  {employee.dateOfBirth ? new Date(employee.dateOfBirth).toLocaleDateString('en-US', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric'
                  }) : 'Not provided'}
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <Users className="h-3 w-3 text-muted-foreground/80" /> Gender & Marital Status
                </Label>
                <p className="text-sm font-medium text-foreground capitalize">
                  {employee.gender || 'Not specified'} {employee.maritalStatus ? `(${employee.maritalStatus})` : ''}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Statutory & Identification Records */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Shield className="h-4 w-4 text-primary" />
                  Statutory & Identification Records
                </CardTitle>
                <CardDescription>Government-issued registry identifiers and demographics</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 md:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <IdCard className="h-3 w-3 text-muted-foreground/80" /> Aadhaar Card Number
                  </Label>
                  <p className="text-sm font-mono font-medium text-foreground">
                    {employee.aadhaarNumber ? `XXXX-XXXX-${employee.aadhaarNumber.replace(/\s+/g, '').slice(-4)}` : 'Not provided'}
                  </p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <IdCard className="h-3 w-3 text-muted-foreground/80" /> PAN Card Number
                  </Label>
                  <p className="text-sm font-mono font-medium text-foreground">
                    {employee.panNumber ? `XXXXX${employee.panNumber.toUpperCase().trim().slice(-5, -1)}X` : 'Not provided'}
                  </p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <Sparkles className="h-3 w-3 text-muted-foreground/80" /> Blood Group
                  </Label>
                  <p className="text-sm font-medium text-foreground uppercase">{employee.bloodGroup || 'Not specified'}</p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <Users className="h-3 w-3 text-muted-foreground/80" /> Nationality
                  </Label>
                  <p className="text-sm font-medium text-foreground capitalize">{employee.nationality || 'Not specified'}</p>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Card 3: Emergency Contact Details */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Heart className="h-4 w-4 text-primary" />
                  Emergency Contact Details
                </CardTitle>
                <CardDescription>Primary contacts to reach out to in case of urgency</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 md:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <UserIcon className="h-3 w-3 text-muted-foreground/80" /> Contact Name
                  </Label>
                  <p className="text-sm font-medium text-foreground">{employee.emergencyContactName || 'Not registered'}</p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <ShieldAlert className="h-3 w-3 text-muted-foreground/80" /> Relationship
                  </Label>
                  <p className="text-sm font-medium text-foreground capitalize">{employee.emergencyContactRelationship || 'Not registered'}</p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <Phone className="h-3 w-3 text-muted-foreground/80" /> Contact Phone
                  </Label>
                  <p className="text-sm font-medium text-foreground">{employee.emergencyContactPhone || 'Not registered'}</p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <Briefcase className="h-3 w-3 text-muted-foreground/80" /> Home Address
                  </Label>
                  <p className="text-sm font-medium text-foreground">{employee.emergencyContactAddress || 'Not registered'}</p>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Card 4: Workspace & Compensation Details */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-primary" />
                Employment & Financial Records
              </CardTitle>
              <CardDescription>Official payroll, CTC, and positioning directory details</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <Building2 className="h-3 w-3 text-muted-foreground/80" /> Active Department
                </Label>
                <p className="text-sm font-semibold text-foreground capitalize">{employee.department}</p>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <Briefcase className="h-3 w-3 text-muted-foreground/80" /> Corporate Designation
                </Label>
                <p className="text-sm font-semibold text-foreground capitalize">{employee.position}</p>
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <Briefcase className="h-3 w-3 text-muted-foreground/80" /> Employment Type
                </Label>
                <p className="text-sm font-semibold text-foreground capitalize">{employee.employmentType || 'Full Time'}</p>
              </div>

              {isEmployeeOrAbove && (
                <>
                  <div className="space-y-1">
                    <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                      <IndianRupee className="h-3 w-3 text-muted-foreground/80" /> Monthly Base Salary
                    </Label>
                    <p className="text-sm font-mono font-bold text-foreground">
                      {employee.salary ? `₹${employee.salary.toLocaleString('en-IN')}` : 'Confidential / Under review'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                      <IndianRupee className="h-3 w-3 text-muted-foreground/80" /> Cost To Company (Annual CTC)
                    </Label>
                    <p className="text-sm font-mono font-semibold text-foreground">
                      {employee.ctc ? `₹${employee.ctc.toLocaleString('en-IN')}` : 'Confidential / Under review'}
                    </p>
                  </div>
                </>
              )}

              <div className="space-y-1">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <Activity className="h-3 w-3 text-muted-foreground/80" /> Workspace Status
                </Label>
                <div className="mt-0.5">
                  <Badge variant={employee.status === 'active' ? 'default' : 'secondary'} className="text-[10px] font-medium capitalize">
                    {employee.status.replace('_', ' ')}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card 5: Direct Deposit Banking Details */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-primary" />
                  Direct Deposit Banking Details
                </CardTitle>
                <CardDescription>Salary disbursement registry accounts and statutory numbers</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 md:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <Landmark className="h-3 w-3 text-muted-foreground/80" /> Bank Name
                  </Label>
                  <p className="text-sm font-medium text-foreground">{employee.bankName || 'Not registered'}</p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <IdCard className="h-3 w-3 text-muted-foreground/80" /> Account Number
                  </Label>
                  <p className="text-sm font-mono font-medium text-foreground">
                    {employee.bankAccountNumber ? `XXXXXX${employee.bankAccountNumber.trim().slice(-4)}` : 'Not registered'}
                  </p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <IdCard className="h-3 w-3 text-muted-foreground/80" /> IFSC Code
                  </Label>
                  <p className="text-sm font-mono font-medium text-foreground uppercase">{employee.ifscCode || 'Not registered'}</p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <IdCard className="h-3 w-3 text-muted-foreground/80" /> Provident Fund (PF) Number
                  </Label>
                  <p className="text-sm font-mono font-medium text-foreground uppercase">{employee.pfNumber || 'Not registered'}</p>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                    <IdCard className="h-3 w-3 text-muted-foreground/80" /> Universal Account Number (UAN)
                  </Label>
                  <p className="text-sm font-mono font-medium text-foreground uppercase">{employee.uanNumber || 'Not registered'}</p>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Card 6: Reporting Manager & Assigned Projects (Read-Only) */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-primary" />
                Reporting Manager &amp; Assigned Projects
              </CardTitle>
              <CardDescription>Your reporting line and active project memberships</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border p-3.5 bg-muted/30">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground">Reporting Manager</Label>
                {reportingManager ? (
                  <div className="mt-1">
                    <p className="text-sm font-semibold">{reportingManager.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {[reportingManager.designation, reportingManager.email].filter(Boolean).join(' • ')}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground mt-1">Not assigned</p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-1.5">
                  <FolderKanban className="h-3 w-3" /> Assigned Projects ({assignedProjects.length})
                </Label>
                {assignedProjects.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No active project assignments.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {assignedProjects.map((p) => (
                      <Badge key={p.id} variant="outline" className="py-1 px-2.5">
                        {p.name}
                        {p.role ? ` (${p.role})` : ''}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Card 7: Medical & Health Insurance (Read-Only) */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Stethoscope className="h-4 w-4 text-primary" />
                  Medical &amp; Health Insurance
                </CardTitle>
                <CardDescription>Company health coverage and medical registry details</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground">Insurance Provider</Label>
                  <p className="text-sm font-medium">{medicalInfo?.insurance_provider || medicalInfo?.insuranceProvider || 'Not enrolled'}</p>
                </div>
                <div>
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground">Policy Number</Label>
                  <p className="text-sm font-mono font-medium">{medicalInfo?.insurance_policy_number || medicalInfo?.insurancePolicyNumber || '—'}</p>
                </div>
                <div>
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground">Policy Expiry</Label>
                  <p className="text-sm font-medium">{medicalInfo?.insurance_expiry || medicalInfo?.insuranceExpiry || '—'}</p>
                </div>
                <div>
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground">Allergies / Conditions</Label>
                  <p className="text-sm font-medium">
                    {[medicalInfo?.allergies, medicalInfo?.medical_conditions || medicalInfo?.medicalConditions]
                      .filter(Boolean)
                      .join(' • ') || 'None recorded'}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Card 8: Allocated Company Assets (Read-Only) */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Laptop className="h-4 w-4 text-primary" />
                  Allocated Company Assets
                </CardTitle>
                <CardDescription>Hardware, access cards, and equipment issued to you</CardDescription>
              </CardHeader>
              <CardContent>
                {assetsList.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No company assets currently allocated.</p>
                ) : (
                  <div className="space-y-2">
                    {assetsList.map((a, idx) => (
                      <div key={a.id || idx} className="flex items-center justify-between border rounded-lg p-3 text-sm">
                        <div>
                          <p className="font-semibold">{a.assetName || a.asset_name || a.assetType || a.asset_type}</p>
                          <p className="text-xs text-muted-foreground">
                            {[a.assetType || a.asset_type, a.serialNumber || a.serial_number ? `S/N: ${a.serialNumber || a.serial_number}` : null]
                              .filter(Boolean)
                              .join(' • ')}
                          </p>
                        </div>
                        <Badge variant="outline" className="capitalize">{a.status || 'assigned'}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Card 9: Skills (Self-Service Add / Remove) */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <Award className="h-4 w-4 text-primary" />
                    Skills &amp; Competencies
                  </CardTitle>
                  <CardDescription>Manage your technical and functional skills</CardDescription>
                </div>
                {empRecordId && (
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => setSkillModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" /> Add Skill
                  </Button>
                )}
              </CardHeader>
              <CardContent>
                {skillsList.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No skills added yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {skillsList.map((s) => (
                      <Badge key={s.id} variant="secondary" className="gap-1.5 py-1 px-2.5">
                        {s.skillName || s.skill_name}
                        <span className="text-[10px] text-muted-foreground capitalize">
                          ({s.proficiencyLevel || s.proficiency_level || 'intermediate'})
                        </span>
                        <button
                          type="button"
                          className="ml-1 hover:text-destructive"
                          onClick={() => handleDeleteSkill(s.id)}
                          title="Remove skill"
                        >
                          ×
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Card 10: Education (Self-Service Add / Remove) */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <GraduationCap className="h-4 w-4 text-primary" />
                    Education History
                  </CardTitle>
                  <CardDescription>Academic qualifications and degrees</CardDescription>
                </div>
                {empRecordId && (
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => setEduModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" /> Add Education
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-2">
                {educationList.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No education records added.</p>
                ) : (
                  educationList.map((ed) => (
                    <div key={ed.id} className="flex items-center justify-between border rounded-lg p-3 text-sm">
                      <div>
                        <p className="font-semibold">{ed.degree}{ed.field_of_study ? ` in ${ed.field_of_study}` : ''}</p>
                        <p className="text-xs text-muted-foreground">
                          {ed.institution}
                          {ed.start_date ? ` • ${ed.start_date} – ${ed.end_date || 'Present'}` : ''}
                        </p>
                      </div>
                      <Button size="icon" variant="ghost" className="text-destructive h-8 w-8" onClick={() => handleDeleteEducation(ed.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}

          {/* Card 11: Previous Experience (Self-Service Add / Remove) */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <Briefcase className="h-4 w-4 text-primary" />
                    Previous Work Experience
                  </CardTitle>
                  <CardDescription>Prior employment history</CardDescription>
                </div>
                {empRecordId && (
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => setExpModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" /> Add Experience
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-2">
                {experienceList.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No prior experience records added.</p>
                ) : (
                  experienceList.map((ex) => (
                    <div key={ex.id} className="flex items-center justify-between border rounded-lg p-3 text-sm">
                      <div>
                        <p className="font-semibold">{ex.designation} — {ex.company_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {ex.start_date} – {ex.end_date || 'Present'}
                        </p>
                      </div>
                      <Button size="icon" variant="ghost" className="text-destructive h-8 w-8" onClick={() => handleDeleteExperience(ex.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}

          {/* Card 12: Dependents / Family Members (Self-Service Add / Remove) */}
          {isEmployeeOrAbove && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    Dependents / Family Members
                  </CardTitle>
                  <CardDescription>Family members for insurance and emergency records</CardDescription>
                </div>
                {empRecordId && (
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => setDepModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" /> Add Dependent
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-2">
                {dependentsList.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No dependents added yet.</p>
                ) : (
                  dependentsList.map((dep) => (
                    <div key={dep.id} className="flex items-center justify-between border rounded-lg p-3 text-sm">
                      <div>
                        <p className="font-semibold">{dep.name} <span className="text-xs font-normal text-muted-foreground capitalize">({dep.relationship})</span></p>
                        <p className="text-xs text-muted-foreground">
                          {[dep.phone, dep.date_of_birth ? `DOB: ${dep.date_of_birth}` : null].filter(Boolean).join(' • ') || 'No extra details'}
                        </p>
                      </div>
                      <Button size="icon" variant="ghost" className="text-destructive h-8 w-8" onClick={() => handleDeleteDependent(dep.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* EDIT PHONE & EMERGENCY CONTACT MODAL */}
      <Dialog open={contactModalOpen} onOpenChange={setContactModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Phone &amp; Emergency Contact</DialogTitle>
            <DialogDescription>Update your personal phone number and emergency contact details.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveContact} className="space-y-3">
            <div className="space-y-1">
              <Label>Personal Phone</Label>
              <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="10-digit mobile number" />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label>Emergency Contact Name</Label>
                <Input value={editEmergName} onChange={(e) => setEditEmergName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Relationship</Label>
                <Input value={editEmergRel} onChange={(e) => setEditEmergRel(e.target.value)} placeholder="e.g. Spouse, Parent" />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Emergency Contact Phone</Label>
              <Input value={editEmergPhone} onChange={(e) => setEditEmergPhone(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Home Address</Label>
              <Input value={editEmergAddr} onChange={(e) => setEditEmergAddr(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setContactModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : 'Save Changes'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ADD SKILL MODAL */}
      <Dialog open={skillModalOpen} onOpenChange={setSkillModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Skill</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddSkill} className="space-y-3">
            <div className="space-y-1">
              <Label>Skill Name *</Label>
              <Input value={newSkillName} onChange={(e) => setNewSkillName(e.target.value)} placeholder="e.g. TypeScript, React" required />
            </div>
            <div className="grid gap-3 grid-cols-2">
              <div className="space-y-1">
                <Label>Category</Label>
                <Input value={newSkillCategory} onChange={(e) => setNewSkillCategory(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Proficiency</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={newSkillLevel} onChange={(e) => setNewSkillLevel(e.target.value)}>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                  <option value="expert">Expert</option>
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSkillModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Adding...' : 'Add Skill'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ADD EDUCATION MODAL */}
      <Dialog open={eduModalOpen} onOpenChange={setEduModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Education</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddEducation} className="space-y-3">
            <div className="space-y-1">
              <Label>Institution *</Label>
              <Input value={newEduInst} onChange={(e) => setNewEduInst(e.target.value)} required />
            </div>
            <div className="grid gap-3 grid-cols-2">
              <div className="space-y-1">
                <Label>Degree *</Label>
                <Input value={newEduDegree} onChange={(e) => setNewEduDegree(e.target.value)} placeholder="e.g. B.Tech" required />
              </div>
              <div className="space-y-1">
                <Label>Field of Study</Label>
                <Input value={newEduField} onChange={(e) => setNewEduField(e.target.value)} placeholder="e.g. Computer Science" />
              </div>
            </div>
            <div className="grid gap-3 grid-cols-2">
              <div className="space-y-1">
                <Label>Start Date</Label>
                <Input type="date" value={newEduStart} onChange={(e) => setNewEduStart(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>End Date</Label>
                <Input type="date" value={newEduEnd} onChange={(e) => setNewEduEnd(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEduModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : 'Save Education'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ADD EXPERIENCE MODAL */}
      <Dialog open={expModalOpen} onOpenChange={setExpModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Previous Experience</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddExperience} className="space-y-3">
            <div className="space-y-1">
              <Label>Company Name *</Label>
              <Input value={newExpCompany} onChange={(e) => setNewExpCompany(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Designation / Role *</Label>
              <Input value={newExpRole} onChange={(e) => setNewExpRole(e.target.value)} required />
            </div>
            <div className="grid gap-3 grid-cols-2">
              <div className="space-y-1">
                <Label>Start Date *</Label>
                <Input type="date" value={newExpStart} onChange={(e) => setNewExpStart(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>End Date</Label>
                <Input type="date" value={newExpEnd} onChange={(e) => setNewExpEnd(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setExpModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : 'Save Experience'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ADD DEPENDENT MODAL */}
      <Dialog open={depModalOpen} onOpenChange={setDepModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Dependent / Family Member</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddDependent} className="space-y-3">
            <div className="grid gap-3 grid-cols-2">
              <div className="space-y-1">
                <Label>Full Name *</Label>
                <Input value={newDepName} onChange={(e) => setNewDepName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Relationship *</Label>
                <Input value={newDepRel} onChange={(e) => setNewDepRel(e.target.value)} placeholder="e.g. Spouse, Child" required />
              </div>
            </div>
            <div className="grid gap-3 grid-cols-2">
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input value={newDepPhone} onChange={(e) => setNewDepPhone(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Date of Birth</Label>
                <Input type="date" value={newDepDob} onChange={(e) => setNewDepDob(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDepModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Saving...' : 'Save Dependent'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
