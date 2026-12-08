'use client';

import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  BookOpen,
  Award,
  CheckCircle2,
  Plus,
  Clock,
  ShieldCheck,
  GraduationCap,
  Calendar,
  Search,
  UserCheck,
  BarChart4,
  Users,
  Trash2,
  ExternalLink,
  MapPin,
  Loader2,
  Sparkles,
  FileCheck2,
  Printer,
  ShieldAlert,
  PlayCircle,
  ClipboardCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { getStoredSessionToken, getStoredUser } from '@/lib/client-session';

const ADMIN_ROLES = new Set([
  'super_admin',
  'superadmin',
  'admin',
  'owner',
  'ceo',
  'cto',
  'hr_manager',
  'hr_executive',
  'cms_administrator',
  'management',
  'manager',
  'project_manager',
]);

const CATEGORIES = ['Technical', 'Soft Skills', 'Compliance', 'Leadership', 'Onboarding', 'Operations'];
const DELIVERY_MODES = ['Self-Paced', 'Live Online', 'In-Person', 'Hybrid'];
const SKILL_LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'] as const;

interface QuizQuestionDraft {
  id: number;
  q: string;
  options: [string, string, string, string];
  correct: string;
}

const emptyQuestion = (id: number): QuizQuestionDraft => ({
  id,
  q: '',
  options: ['', '', '', ''],
  correct: '',
});

export default function TrainingAndSkillsPage() {
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [currentEmployeeId, setCurrentEmployeeId] = useState<number | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [programs, setPrograms] = useState<any[]>([]);
  const [assessments, setAssessments] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [skills, setSkills] = useState<any[]>([]);
  const [certifications, setCertifications] = useState<any[]>([]);
  const [companyBranding, setCompanyBranding] = useState<any>({
    companyName: 'Company',
    logoUrl: null,
    stampUrl: null,
    signatureUrl: null,
    signatoryName: 'Authorized Signatory',
    signatoryTitle: 'HR & L&D Director',
  });

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<string>('my_learning');

  // Filters
  const [courseSearch, setCourseSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [enrollFilter, setEnrollFilter] = useState('all');

  // Admin: Focused employee for Team Skills & Certs
  const [selectedEmpId, setSelectedEmpId] = useState<number | null>(null);

  // Admin: Create Course + Quiz Form
  const [progTitle, setProgTitle] = useState('');
  const [progCategory, setProgCategory] = useState('Technical');
  const [progInstructor, setProgInstructor] = useState('');
  const [progHours, setProgHours] = useState('4');
  const [progMethod, setProgMethod] = useState('Self-Paced');
  const [progDesc, setProgDesc] = useState('');
  const [passPercentage, setPassPercentage] = useState('70');
  const [quizDrafts, setQuizDrafts] = useState<QuizQuestionDraft[]>([emptyQuestion(1)]);

  // Admin: Edit Quiz Modal for existing course
  const [quizEditProgram, setQuizEditProgram] = useState<any | null>(null);
  const [editPassPct, setEditPassPct] = useState('70');
  const [editQuizDrafts, setEditQuizDrafts] = useState<QuizQuestionDraft[]>([emptyQuestion(1)]);

  // Admin: Schedule Session Form
  const [sessProgId, setSessProgId] = useState<number | 'custom' | null>(null);
  const [sessCustomTopic, setSessCustomTopic] = useState('');
  const [sessStart, setSessStart] = useState('');
  const [sessEnd, setSessEnd] = useState('');
  const [sessVenue, setSessVenue] = useState('');
  const [sessLink, setSessLink] = useState('');

  // Admin: Edit Session Modal
  const [editingSession, setEditingSession] = useState<any | null>(null);
  const [editSessProgId, setEditSessProgId] = useState<number | 'custom' | null>(null);
  const [editSessCustomTopic, setEditSessCustomTopic] = useState('');
  const [editSessStart, setEditSessStart] = useState('');
  const [editSessEnd, setEditSessEnd] = useState('');
  const [editSessVenue, setEditSessVenue] = useState('');
  const [editSessLink, setEditSessLink] = useState('');

  // Admin: Assign Training Form
  const [assignEmpId, setAssignEmpId] = useState<number | null>(null);
  const [assignProgId, setAssignProgId] = useState<number | null>(null);

  // Skill Form
  const [skillName, setSkillName] = useState('');
  const [skillLevel, setSkillLevel] = useState<string>('intermediate');
  const [skillExp, setSkillExp] = useState('1');

  // Certification Form
  const [certName, setCertName] = useState('');
  const [certOrg, setCertOrg] = useState('');
  const [certCredId, setCertCredId] = useState('');
  const [certIssue, setCertIssue] = useState('');
  const [certExpiry, setCertExpiry] = useState('');

  // Employee: Study & Assessment Modal
  const [learningEnrollment, setLearningEnrollment] = useState<any | null>(null);
  const [learningStep, setLearningStep] = useState<'study' | 'quiz' | 'result'>('study');
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [assessmentResult, setAssessmentResult] = useState<any | null>(null);

  // Certificate Viewer Modal
  const [activeCertificate, setActiveCertificate] = useState<any | null>(null);
  const [downloadingCert, setDownloadingCert] = useState(false);

  const urlToPngDataUri = async (url?: string | null): Promise<string | null> => {
    if (!url) return null;
    if (url.startsWith('data:image/')) return url;
    try {
      const token = getStoredSessionToken();
      const target = url.startsWith('/api/') && token && !url.includes('token=')
        ? `${url}${url.includes('?') ? '&' : '?'}inline=1`
        : url;
      const res = await fetch(target, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: 'include',
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      // Normalize to PNG via canvas so jsPDF always accepts it cleanly
      return await new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth || 200;
          c.height = img.naturalHeight || 200;
          const ctx = c.getContext('2d');
          if (!ctx) return resolve(dataUrl);
          ctx.drawImage(img, 0, 0);
          resolve(c.toDataURL('image/png'));
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
      });
    } catch {
      return null;
    }
  };

  const handleDownloadCertificatePdf = async () => {
    if (!activeCertificate) return;
    setDownloadingCert(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const W = 297;
      const H = 210;
      const cx = W / 2;

      const [logoData, stampData, sigData] = await Promise.all([
        urlToPngDataUri(activeCertificate.branding?.logoUrl),
        urlToPngDataUri(activeCertificate.branding?.stampUrl),
        urlToPngDataUri(activeCertificate.branding?.signatureUrl),
      ]);

      // Background
      doc.setFillColor(255, 254, 250); // #FFFEFA
      doc.rect(0, 0, W, H, 'F');

      // Outer Navy Border
      doc.setDrawColor(7, 26, 77); // #071A4D
      doc.setLineWidth(2.4);
      doc.rect(10, 10, W - 20, H - 20);

      // Inner Gold Border
      doc.setDrawColor(197, 155, 39); // #C59B27
      doc.setLineWidth(0.7);
      doc.rect(14, 14, W - 28, H - 28);

      // Corner Gold Accents
      doc.setFillColor(197, 155, 39);
      [[14, 14], [W - 18, 14], [14, H - 18], [W - 18, H - 18]].forEach(([x, y]) => {
        doc.rect(x, y, 4, 4, 'F');
      });

      // Top: Company Logo & Name
      const companyName = String(activeCertificate.branding?.companyName || 'COMPANY').toUpperCase();
      let headerY = 30;
      if (logoData) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        const textW = doc.getTextWidth(companyName);
        const logoSize = 12;
        const totalW = logoSize + 4 + textW;
        const startX = cx - totalW / 2;
        try {
          doc.addImage(logoData, 'PNG', startX, headerY - 8.5, logoSize, logoSize);
        } catch {}
        doc.setTextColor(7, 26, 77);
        doc.text(companyName, startX + logoSize + 4, headerY);
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.setTextColor(7, 26, 77);
        doc.text(companyName, cx, headerY, { align: 'center' });
      }

      // Gold divider under company name
      doc.setDrawColor(197, 155, 39);
      doc.setLineWidth(0.8);
      doc.line(cx - 20, 36, cx + 20, 36);

      // Title
      doc.setFont('times', 'bold');
      doc.setFontSize(32);
      doc.setTextColor(7, 26, 77);
      doc.text('CERTIFICATE', cx, 55, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(184, 134, 11); // #B8860B
      doc.text('O F   C O M P L E T I O N', cx, 63, { align: 'center' });

      // Presented to
      doc.setFont('times', 'italic');
      doc.setFontSize(11);
      doc.setTextColor(100, 116, 139);
      doc.text('This certificate is proudly presented to', cx, 77, { align: 'center' });

      // Recipient Name
      const recipientName = String(activeCertificate.recipientName || 'Employee');
      doc.setFont('times', 'bold');
      doc.setFontSize(28);
      doc.setTextColor(7, 26, 77);
      doc.text(recipientName, cx, 93, { align: 'center' });

      const nameLineW = Math.max(70, Math.min(150, doc.getTextWidth(recipientName) + 24));
      doc.setDrawColor(197, 155, 39);
      doc.setLineWidth(0.7);
      doc.line(cx - nameLineW / 2, 97, cx + nameLineW / 2, 97);

      // Description + Course Name
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        'for successfully completing the corporate training program & passing the required assessment for',
        cx,
        109,
        { align: 'center' }
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(15, 23, 42);
      const courseLines = doc.splitTextToSize(String(activeCertificate.courseName || ''), 210);
      doc.text(courseLines, cx, 120, { align: 'center' });

      if (activeCertificate.score !== undefined && activeCertificate.score !== null) {
        const scoreY = 120 + courseLines.length * 7 + 4;
        const scoreText = `Assessment Score: ${activeCertificate.score}%`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        const pillW = doc.getTextWidth(scoreText) + 12;
        doc.setFillColor(236, 253, 245);
        doc.setDrawColor(167, 243, 208);
        doc.roundedRect(cx - pillW / 2, scoreY - 5, pillW, 7.5, 3.5, 3.5, 'FD');
        doc.setTextColor(4, 120, 87);
        doc.text(scoreText, cx, scoreY, { align: 'center' });
      }

      // Footer Divider
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.4);
      doc.line(24, 154, W - 24, 154);

      // Footer Left: Issue Date & Certificate ID
      const formattedDate = activeCertificate.issueDate
        ? new Date(activeCertificate.issueDate).toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : '—';

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Issue Date:', 26, 170);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text(formattedDate, 46, 170);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text('Certificate ID:', 26, 178);
      doc.setFont('courier', 'bold');
      doc.setTextColor(7, 26, 77);
      doc.text(String(activeCertificate.credentialId || ''), 51, 178);

      // Footer Center: Stamp
      if (stampData) {
        try {
          doc.addImage(stampData, 'PNG', cx - 12, 158, 24, 24);
        } catch {}
      }

      // Footer Right: Signature
      const sigX = W - 58;
      if (sigData) {
        try {
          doc.addImage(sigData, 'PNG', sigX - 18, 157, 36, 14);
        } catch {}
      }
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.5);
      doc.line(sigX - 28, 173, sigX + 28, 173);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(String(activeCertificate.branding?.signatoryName || 'Authorized Signatory'), sigX, 179, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(String(activeCertificate.branding?.signatoryTitle || 'HR & L&D Director'), sigX, 184.5, { align: 'center' });

      const safeName = recipientName.replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`Certificate_${safeName}_${activeCertificate.credentialId}.pdf`);
      toast.success('Certificate PDF downloaded!');
    } catch (err) {
      console.error('Certificate PDF error:', err);
      toast.error('Failed to generate certificate PDF');
    } finally {
      setDownloadingCert(false);
    }
  };

  // Certificate Verification Tab
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<any | null>(null);

  const authHeaders = () => {
    const token = getStoredSessionToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  useEffect(() => {
    void loadInitialData();
  }, []);

  const loadEmployeeScopedData = async (empId: number | null, adminMode: boolean) => {
    const headers = authHeaders();
    const enrollUrl = adminMode
      ? '/api/training/enrollments'
      : empId
        ? `/api/training/enrollments?employeeId=${empId}`
        : null;

    const [enrollRes, skillsRes, certsRes] = await Promise.all([
      enrollUrl ? fetch(enrollUrl, { headers, credentials: 'include' }) : Promise.resolve(null),
      empId ? fetch(`/api/skills/matrix?employeeId=${empId}`, { headers, credentials: 'include' }) : Promise.resolve(null),
      empId ? fetch(`/api/certifications?employeeId=${empId}`, { headers, credentials: 'include' }) : Promise.resolve(null),
    ]);

    if (enrollRes?.ok) {
      const data = await enrollRes.json();
      setEnrollments(Array.isArray(data) ? data : []);
    }
    if (skillsRes?.ok) {
      const data = await skillsRes.json();
      setSkills(Array.isArray(data) ? data : []);
    }
    if (certsRes?.ok) {
      const data = await certsRes.json();
      setCertifications(Array.isArray(data) ? data : []);
    }
  };

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const headers = authHeaders();
      let userObj = getStoredUser();

      const [meRes, empRes, progRes, assessRes, sessRes, settingsRes] = await Promise.all([
        fetch('/api/auth/me', { headers, credentials: 'include' }),
        fetch('/api/employees?limit=500', { headers, credentials: 'include' }),
        fetch('/api/training/programs', { headers, credentials: 'include' }),
        fetch('/api/training/assessments', { headers, credentials: 'include' }),
        fetch('/api/training/sessions', { headers, credentials: 'include' }),
        fetch('/api/company-settings', { headers, credentials: 'include' }),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData?.user) userObj = meData.user;
      }
      setCurrentUser(userObj);

      if (settingsRes.ok) {
        const sJson = await settingsRes.json();
        const s = sJson?.data || {};
        setCompanyBranding({
          companyName: s.companyName || 'Company',
          logoUrl: s.logoUrl || null,
          stampUrl: s.stampUrl || null,
          signatureUrl: s.digitalSignatureUrl || null,
          signatoryName: s.signatoryName || 'Authorized Signatory',
          signatoryTitle: s.signatoryTitle || 'HR & L&D Director',
        });
      }

      const rawRole = String(userObj?.role || userObj?.rawRole || '')
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      const adminMode = ADMIN_ROLES.has(rawRole);
      setIsAdmin(adminMode);
      setActiveTab(adminMode ? 'overview' : 'my_learning');

      let myEmpId: number | null = null;
      let empList: any[] = [];
      if (empRes.ok) {
        const empJson = await empRes.json();
        empList = Array.isArray(empJson) ? empJson : empJson?.data || [];
        setEmployees(empList);

        const userEmail = String(userObj?.email || '').toLowerCase().trim();
        const matched =
          (userEmail &&
            empList.find(
              (e: any) =>
                String(e.email || '').toLowerCase().trim() === userEmail ||
                String(e.workEmail || '').toLowerCase().trim() === userEmail ||
                String(e.officeEmail || '').toLowerCase().trim() === userEmail
            )) ||
          (userObj?.providerUserId &&
            empList.find((e: any) => String(e.userId) === String(userObj.providerUserId))) ||
          (userObj?.id && empList.find((e: any) => String(e.userId) === String(userObj.id)));

        if (matched) {
          myEmpId = matched.id;
          setCurrentEmployeeId(matched.id);
        }
      }

      if (progRes.ok) {
        const progs = await progRes.json();
        const list = Array.isArray(progs) ? progs : [];
        setPrograms(list);
        if (list.length > 0) {
          setAssignProgId(list[0].id);
          setSessProgId(list[0].id);
        }
      }

      if (assessRes.ok) {
        const aData = await assessRes.json();
        setAssessments(Array.isArray(aData) ? aData : []);
      }

      if (sessRes.ok) {
        const sess = await sessRes.json();
        setSessions(Array.isArray(sess) ? sess : []);
      }

      const focusEmpId = adminMode ? (empList[0]?.id ?? null) : myEmpId;
      setSelectedEmpId(focusEmpId);
      setAssignEmpId(empList[0]?.id ?? null);

      await loadEmployeeScopedData(focusEmpId, adminMode);
    } catch (err) {
      console.error('Training module load error:', err);
      toast.error('Failed to load Training & Skills data');
    } finally {
      setLoading(false);
    }
  };

  const handleEmployeeFocusChange = async (empId: number) => {
    setSelectedEmpId(empId);
    await loadEmployeeScopedData(empId, isAdmin);
  };

  const validateQuizQuestions = (drafts: QuizQuestionDraft[]) => {
    const cleaned = drafts
      .filter((d) => d.q.trim().length > 0)
      .map((d, i) => ({
        id: i + 1,
        q: d.q.trim(),
        options: d.options.map((o) => o.trim()).filter(Boolean),
        correct: d.correct.trim(),
      }));

    for (const item of cleaned) {
      if (item.options.length < 2) {
        throw new Error(`Question "${item.q}" needs at least 2 options`);
      }
      if (!item.correct || !item.options.includes(item.correct)) {
        throw new Error(`Select a valid correct answer for "${item.q}"`);
      }
    }
    return cleaned;
  };

  // --- Admin: Create Course + Assessment Test ---
  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progTitle.trim()) return toast.error('Course title is required');
    if (!progDesc.trim()) return toast.error('Study material / course content is required so employees can learn');

    let validQuestions: any[] = [];
    try {
      validQuestions = validateQuizQuestions(quizDrafts);
      if (validQuestions.length === 0) {
        return toast.error('Add at least 1 test question so employees must pass an assessment to complete the course');
      }
    } catch (err: any) {
      return toast.error(err.message);
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/training/programs', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          title: progTitle.trim(),
          category: progCategory,
          instructor: progInstructor.trim() || 'Internal Trainer',
          durationHours: Number(progHours) || 1,
          deliveryMethod: progMethod,
          description: progDesc.trim(),
          passingCriteria: Number(passPercentage) || 70,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.message || 'Failed to create course');
      }
      const created = await res.json();

      // Save assessment questions for this course
      const assessRes = await fetch('/api/training/assessments', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          programId: created.id,
          title: `${created.title} - Final Assessment`,
          durationMinutes: 30,
          passPercentage: Number(passPercentage) || 70,
          questions: validQuestions,
        }),
      });
      if (assessRes.ok) {
        const createdAssess = await assessRes.json();
        setAssessments((prev) => [createdAssess, ...prev]);
      }

      setPrograms((prev) => [created, ...prev]);
      if (!assignProgId) setAssignProgId(created.id);
      if (!sessProgId) setSessProgId(created.id);
      setProgTitle('');
      setProgInstructor('');
      setProgHours('4');
      setProgDesc('');
      setPassPercentage('70');
      setQuizDrafts([emptyQuestion(1)]);
      toast.success('Course & assessment test created!');
    } catch (err: any) {
      toast.error(err.message || 'Could not create course');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditQuizModal = (program: any) => {
    const existing = assessments.find((a) => Number(a.program_id) === Number(program.id));
    setQuizEditProgram(program);
    setEditPassPct(String(existing?.pass_percentage || program.passing_criteria || 70));
    if (existing?.questions && Array.isArray(existing.questions) && existing.questions.length > 0) {
      setEditQuizDrafts(
        existing.questions.map((q: any, idx: number) => ({
          id: idx + 1,
          q: q.q || '',
          options: [
            q.options?.[0] || '',
            q.options?.[1] || '',
            q.options?.[2] || '',
            q.options?.[3] || '',
          ],
          correct: q.correct || '',
        }))
      );
    } else {
      setEditQuizDrafts([emptyQuestion(1)]);
    }
  };

  const handleSaveQuizForProgram = async () => {
    if (!quizEditProgram) return;
    let validQuestions: any[] = [];
    try {
      validQuestions = validateQuizQuestions(editQuizDrafts);
      if (validQuestions.length === 0) {
        return toast.error('Add at least 1 valid question');
      }
    } catch (err: any) {
      return toast.error(err.message);
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/training/assessments', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          programId: quizEditProgram.id,
          title: `${quizEditProgram.title} - Final Assessment`,
          durationMinutes: 30,
          passPercentage: Number(editPassPct) || 70,
          questions: validQuestions,
        }),
      });
      if (!res.ok) throw new Error('Failed to save test');
      const saved = await res.json();
      setAssessments((prev) => {
        const rest = prev.filter((a) => Number(a.program_id) !== Number(quizEditProgram.id));
        return [saved, ...rest];
      });
      setQuizEditProgram(null);
      toast.success('Course test updated!');
    } catch (err: any) {
      toast.error(err.message || 'Could not save test');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCourse = async (id: number) => {
    try {
      const res = await fetch(`/api/training/programs?id=${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Delete failed');
      setPrograms((prev) => prev.filter((p) => p.id !== id));
      toast.success('Course removed');
    } catch {
      toast.error('Could not delete course');
    }
  };

  // --- Admin: Schedule Session ---
  const handleScheduleSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const isCustom = sessProgId === 'custom' || !sessProgId;
    if (isCustom && !sessCustomTopic.trim()) {
      return toast.error('Please select a course or enter a custom session topic');
    }
    if (!sessStart || !sessEnd) {
      return toast.error('Start time and end time are required');
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/training/sessions', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          programId: sessProgId === 'custom' ? null : sessProgId,
          customTopic: sessProgId === 'custom' ? sessCustomTopic.trim() : undefined,
          startDate: new Date(sessStart).toISOString(),
          endDate: new Date(sessEnd).toISOString(),
          venue: sessVenue.trim() || null,
          meetingLink: sessLink.trim() || null,
        }),
      });
      if (!res.ok) throw new Error('Failed to schedule session');
      const created = await res.json();
      setSessions((prev) => [...prev, created]);
      setSessCustomTopic('');
      setSessStart('');
      setSessEnd('');
      setSessVenue('');
      setSessLink('');
      toast.success('Training session scheduled');
    } catch (err: any) {
      toast.error(err.message || 'Failed to schedule session');
    } finally {
      setSubmitting(false);
    }
  };

  const toLocalInputString = (isoStr?: string | null) => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const openEditSessionModal = (session: any) => {
    setEditingSession(session);
    setEditSessProgId(session.program_id ? Number(session.program_id) : 'custom');
    setEditSessCustomTopic('');
    setEditSessStart(toLocalInputString(session.start_date));
    setEditSessEnd(toLocalInputString(session.end_date));
    setEditSessVenue(session.venue || '');
    setEditSessLink(session.meeting_link || '');
  };

  const handleUpdateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSession) return;
    const isCustom = editSessProgId === 'custom' || !editSessProgId;
    if (isCustom && !editSessCustomTopic.trim()) {
      return toast.error('Please select a course or enter a custom topic');
    }
    if (!editSessStart || !editSessEnd) {
      return toast.error('Start time and end time are required');
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/training/sessions', {
        method: 'PUT',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          id: editingSession.id,
          programId: editSessProgId === 'custom' ? null : editSessProgId,
          customTopic: editSessProgId === 'custom' ? editSessCustomTopic.trim() : undefined,
          startDate: new Date(editSessStart).toISOString(),
          endDate: new Date(editSessEnd).toISOString(),
          venue: editSessVenue.trim() || null,
          meetingLink: editSessLink.trim() || null,
        }),
      });
      if (!res.ok) throw new Error('Failed to update session');
      const updated = await res.json();
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setEditingSession(null);
      toast.success('Session updated');
    } catch (err: any) {
      toast.error(err.message || 'Could not update session');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSession = async (id: number) => {
    try {
      const res = await fetch(`/api/training/sessions?id=${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed');
      setSessions((prev) => prev.filter((s) => s.id !== id));
      toast.success('Session cancelled');
    } catch {
      toast.error('Could not delete session');
    }
  };

  // --- Assign / Self-Enroll ---
  const handleEnrollOrAssign = async (programId: number, empId: number | null, mode: 'assigned' | 'self') => {
    if (!empId) return toast.error('Employee profile not found');
    const already = enrollments.some(
      (en) => Number(en.program_id) === Number(programId) && Number(en.employee_id) === Number(empId)
    );
    if (already) {
      return toast.info(mode === 'self' ? 'You are already enrolled in this course' : 'Employee is already assigned');
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/training/enrollments', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          programId,
          employeeId: empId,
          status: 'enrolled',
          progressPercentage: 0,
          enrolmentType: mode,
        }),
      });
      if (!res.ok) throw new Error('Enrollment failed');
      const created = await res.json();
      setEnrollments((prev) => [created, ...prev]);
      toast.success(mode === 'assigned' ? 'Training assigned to employee' : 'Enrolled in course');
    } catch (err: any) {
      toast.error(err.message || 'Could not enroll');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEnrollment = async (id: number) => {
    try {
      const res = await fetch(`/api/training/enrollments?id=${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed');
      setEnrollments((prev) => prev.filter((e) => e.id !== id));
      toast.success('Enrollment removed');
    } catch {
      toast.error('Could not remove enrollment');
    }
  };

  // --- Employee: Study & Take Assessment ---
  const openStudyModal = (enrollment: any) => {
    setLearningEnrollment(enrollment);
    setLearningStep('study');
    setQuizAnswers({});
    setAssessmentResult(null);
  };

  const handleProceedToQuiz = async () => {
    if (!learningEnrollment) return;
    if ((learningEnrollment.progress_percentage ?? 0) < 50 && learningEnrollment.status !== 'completed') {
      try {
        const res = await fetch('/api/training/enrollments', {
          method: 'PUT',
          headers: authHeaders(),
          credentials: 'include',
          body: JSON.stringify({
            id: learningEnrollment.id,
            status: 'in_progress',
            progressPercentage: 50,
          }),
        });
        if (res.ok) {
          const updated = await res.json();
          setEnrollments((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
          setLearningEnrollment(updated);
        }
      } catch {}
    }
    setLearningStep('quiz');
  };

  const handleSubmitAssessment = async () => {
    if (!learningEnrollment) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/training/complete-assessment', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          enrollmentId: learningEnrollment.id,
          programId: learningEnrollment.program_id,
          answers: quizAnswers,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Could not grade assessment');
      }

      if (data.enrollment) {
        setEnrollments((prev) => prev.map((e) => (e.id === data.enrollment.id ? data.enrollment : e)));
        setLearningEnrollment(data.enrollment);
      }
      if (data.certificate) {
        setCertifications((prev) => {
          const exists = prev.some((c) => c.credential_id === data.certificate.credential_id);
          return exists ? prev : [data.certificate, ...prev];
        });
      }
      setAssessmentResult(data);
      setLearningStep('result');
      if (data.passed) {
        toast.success(`Passed (${data.score}%)! Certificate ${data.credentialId} generated.`);
      } else {
        toast.error(`Scored ${data.score}% — ${data.passPercentage}% required to pass.`);
      }
    } catch (err: any) {
      toast.error(err.message || 'Assessment submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  const openCertificatePreview = (certInfo: {
    credentialId: string;
    courseName: string;
    recipientName: string;
    issueDate: string;
    score?: number | null;
  }) => {
    setActiveCertificate({
      ...certInfo,
      branding: companyBranding,
    });
  };

  // --- Certificate Verification ---
  const handleVerifyCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return toast.error('Enter a Certificate ID (e.g. CERT-2026-...)');
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await fetch(`/api/training/certificates/verify?code=${encodeURIComponent(verifyCode.trim())}`, {
        headers: authHeaders(),
        credentials: 'include',
      });
      const data = await res.json();
      setVerifyResult(data);
    } catch {
      toast.error('Verification request failed');
    } finally {
      setVerifying(false);
    }
  };

  // --- Skills ---
  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmpId = isAdmin ? selectedEmpId : currentEmployeeId;
    if (!targetEmpId) return toast.error('Employee profile not resolved');
    if (!skillName.trim()) return toast.error('Skill name is required');

    setSubmitting(true);
    try {
      const res = await fetch('/api/skills/matrix', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          employeeId: targetEmpId,
          skillName: skillName.trim(),
          proficiencyLevel: skillLevel,
          yearsOfExperience: Number(skillExp) || 0,
        }),
      });
      if (!res.ok) throw new Error('Failed to save skill');
      const saved = await res.json();
      setSkills((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
      setSkillName('');
      setSkillExp('1');
      toast.success('Skill saved');
    } catch (err: any) {
      toast.error(err.message || 'Could not add skill');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSkill = async (id: number) => {
    try {
      const res = await fetch(`/api/skills/matrix?id=${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed');
      setSkills((prev) => prev.filter((s) => s.id !== id));
      toast.success('Skill removed');
    } catch {
      toast.error('Could not remove skill');
    }
  };

  // --- Certifications ---
  const handleAddCert = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmpId = isAdmin ? selectedEmpId : currentEmployeeId;
    if (!targetEmpId) return toast.error('Employee profile not resolved');
    if (!certName.trim() || !certOrg.trim()) {
      return toast.error('Certificate name and issuing organization are required');
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/certifications', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          employeeId: targetEmpId,
          name: certName.trim(),
          issuingOrganization: certOrg.trim(),
          credentialId: certCredId.trim() || null,
          issueDate: certIssue || null,
          expiryDate: certExpiry || null,
          verificationStatus: isAdmin ? 'verified' : 'pending',
        }),
      });
      if (!res.ok) throw new Error('Failed to add certification');
      const created = await res.json();
      setCertifications((prev) => [created, ...prev]);
      setCertName('');
      setCertOrg('');
      setCertCredId('');
      setCertIssue('');
      setCertExpiry('');
      toast.success('Certification saved');
    } catch (err: any) {
      toast.error(err.message || 'Could not add certification');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCert = async (id: number) => {
    try {
      const res = await fetch(`/api/certifications?id=${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed');
      setCertifications((prev) => prev.filter((c) => c.id !== id));
      toast.success('Certification removed');
    } catch {
      toast.error('Could not remove certification');
    }
  };

  // Derived data
  const empNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const e of employees) {
      const name = `${e.firstName || ''} ${e.lastName || ''}`.trim() || e.email || `Employee #${e.id}`;
      map.set(Number(e.id), name);
    }
    return map;
  }, [employees]);

  const currentUserFullName = useMemo(() => {
    const authName = `${currentUser?.firstName || ''} ${currentUser?.lastName || ''}`.trim();
    if (authName) return authName;
    if (currentEmployeeId && empNameMap.has(currentEmployeeId)) {
      return empNameMap.get(currentEmployeeId)!;
    }
    return currentUser?.email || 'Employee';
  }, [currentEmployeeId, empNameMap, currentUser]);

  const filteredPrograms = useMemo(() => {
    return programs.filter((p) => {
      if (p.category === 'Live Session') return false;
      const matchesCat = categoryFilter === 'All' || p.category === categoryFilter;
      const q = courseSearch.toLowerCase();
      const matchesSearch =
        !q ||
        String(p.title || '').toLowerCase().includes(q) ||
        String(p.instructor || '').toLowerCase().includes(q) ||
        String(p.description || '').toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [programs, categoryFilter, courseSearch]);

  const visibleEnrollments = useMemo(() => {
    if (enrollFilter === 'all') return enrollments;
    return enrollments.filter((e) => e.status === enrollFilter);
  }, [enrollments, enrollFilter]);

  const completedCount = enrollments.filter((e) => e.status === 'completed').length;
  const inProgressCount = enrollments.filter((e) => e.status === 'in_progress').length;

  const activeAssessment = useMemo(() => {
    if (!learningEnrollment) return null;
    return assessments.find((a) => Number(a.program_id) === Number(learningEnrollment.program_id)) || null;
  }, [learningEnrollment, assessments]);

  const statusBadge = (status: string) => {
    if (status === 'completed') return 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20';
    if (status === 'in_progress') return 'bg-amber-500/10 text-amber-600 border-amber-500/20';
    return 'bg-blue-500/10 text-blue-600 border-blue-500/20';
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#f87941]" />
        <p className="text-xs font-medium text-muted-foreground">Loading Training & Skills...</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto animate-fadeIn">
      {/* Print CSS for Official Certificate */}
      <style jsx global>{`
        @page {
          size: A4 landscape;
          margin: 10mm;
        }
        @media print {
          body * {
            visibility: hidden !important;
          }
          #certificatePrintArea,
          #certificatePrintArea * {
            visibility: visible !important;
          }
          #certificatePrintArea {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            box-shadow: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-gradient-to-br from-slate-900 via-slate-800 to-zinc-950 p-6 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-[#f87941] via-orange-400 to-amber-500 bg-clip-text text-transparent flex items-center gap-2.5">
            <GraduationCap className="h-7 w-7 text-[#f87941]" />
            {isAdmin ? 'Training & Skills Administration' : 'My Learning & Skills'}
          </h1>
          <p className="text-slate-400 text-xs md:text-sm mt-1">
            {isAdmin
              ? 'Create courses with study material & tests, assign trainings, and issue verifiable company certificates.'
              : 'Study assigned courses, pass assessments to earn company certificates, and track your skills.'}
          </p>
        </div>
        <Badge className="bg-[#f87941]/10 text-[#f87941] border border-[#f87941]/30 px-3 py-1 text-xs font-semibold">
          <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
          {isAdmin ? 'HR / Manager Access' : 'Employee Portal'}
        </Badge>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2 border-b border-slate-200 dark:border-zinc-800">
        {(isAdmin
          ? [
              { id: 'overview', label: 'Overview & Assignments', icon: BarChart4 },
              { id: 'courses', label: 'Courses, Content & Tests', icon: BookOpen },
              { id: 'skills', label: 'Team Skills & Certs', icon: Award },
              { id: 'verify', label: 'Verify Certificate', icon: FileCheck2 },
            ]
          : [
              { id: 'my_learning', label: 'My Learning', icon: GraduationCap },
              { id: 'catalog', label: 'Course Catalog', icon: BookOpen },
              { id: 'my_skills', label: 'My Skills & Certifications', icon: Award },
              { id: 'verify', label: 'Verify Certificate', icon: FileCheck2 },
            ]
        ).map((tab) => (
          <Button
            key={tab.id}
            variant={activeTab === tab.id ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab(tab.id)}
            className={
              activeTab === tab.id
                ? 'bg-[#f87941] hover:bg-[#e06634] text-white font-semibold'
                : 'text-slate-600 dark:text-slate-400'
            }
          >
            <tab.icon className="h-4 w-4 mr-1.5" />
            {tab.label}
          </Button>
        ))}
      </div>

      {/* ===================================================================
          ADMIN TAB 1: OVERVIEW & ASSIGNMENTS
      ==================================================================== */}
      {isAdmin && activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-[#f87941]/10 text-[#f87941]"><BookOpen className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Total Courses</p>
                  <h3 className="text-2xl font-bold">{programs.length}</h3>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600"><Users className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Total Enrollments</p>
                  <h3 className="text-2xl font-bold">{enrollments.length}</h3>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600"><Clock className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">In Progress</p>
                  <h3 className="text-2xl font-bold">{inProgressCount}</h3>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600"><CheckCircle2 className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Completed</p>
                  <h3 className="text-2xl font-bold">{completedCount}</h3>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#f87941]" />
                Assign Training to Employee
              </CardTitle>
              <CardDescription>Employees will study the material and pass the course test to earn their certificate.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Employee</Label>
                  <select
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs font-medium"
                    value={assignEmpId || ''}
                    onChange={(e) => setAssignEmpId(Number(e.target.value))}
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.firstName} {emp.lastName} ({emp.designation || 'Staff'})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Course</Label>
                  <select
                    className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs font-medium"
                    value={assignProgId || ''}
                    onChange={(e) => setAssignProgId(Number(e.target.value))}
                  >
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.category || 'General'})
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  disabled={submitting || !assignEmpId || !assignProgId}
                  onClick={() => assignProgId && handleEnrollOrAssign(assignProgId, assignEmpId, 'assigned')}
                  className="bg-[#f87941] hover:bg-[#e06634] text-white h-10"
                >
                  <Plus className="h-4 w-4 mr-1.5" /> Assign Course
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold">Employee Training Tracker</CardTitle>
                <CardDescription>Track test scores, completion status, and issued certificates.</CardDescription>
              </div>
              <div className="flex gap-1.5">
                {['all', 'enrolled', 'in_progress', 'completed'].map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={enrollFilter === st ? 'default' : 'outline'}
                    onClick={() => setEnrollFilter(st)}
                    className={enrollFilter === st ? 'bg-[#f87941] text-white' : ''}
                  >
                    {st === 'all' ? 'All' : st.replace('_', ' ')}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {visibleEnrollments.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">No enrollments found.</p>
              ) : (
                visibleEnrollments.map((en) => (
                  <div key={en.id} className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-xl border bg-card">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm">{en.training_programs?.title || `Course #${en.program_id}`}</span>
                        <Badge variant="outline" className={statusBadge(en.status)}>
                          {String(en.status || 'enrolled').replace('_', ' ')}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {en.enrolment_type === 'assigned' ? 'Assigned' : 'Self-Enrolled'}
                        </Badge>
                        {en.assessment_score !== null && en.assessment_score !== undefined && (
                          <Badge variant="outline" className="text-[10px]">Score: {en.assessment_score}%</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Employee: <span className="font-semibold text-foreground">{empNameMap.get(Number(en.employee_id)) || `#${en.employee_id}`}</span>
                        {' • '}Progress: <span className="font-semibold">{en.progress_percentage ?? 0}%</span>
                        {en.certificate_url && ` • Cert ID: ${en.certificate_url}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {en.status === 'completed' && en.certificate_url && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            openCertificatePreview({
                              credentialId: en.certificate_url,
                              courseName: en.training_programs?.title || `Course #${en.program_id}`,
                              recipientName: empNameMap.get(Number(en.employee_id)) || `Employee #${en.employee_id}`,
                              issueDate: (en.completed_at || new Date().toISOString()).slice(0, 10),
                              score: en.assessment_score,
                            })
                          }
                        >
                          <Award className="h-3.5 w-3.5 mr-1 text-[#f87941]" /> Certificate
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => handleDeleteEnrollment(en.id)} className="text-rose-500 hover:bg-rose-500/10">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================
          ADMIN TAB 2: COURSES, STUDY MATERIAL & TEST BUILDER
      ==================================================================== */}
      {isAdmin && activeTab === 'courses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold">Create Training Course & Assessment</CardTitle>
                <CardDescription>Add study material and quiz questions so employees learn seriously.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateCourse} className="space-y-3.5">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Course Title *</Label>
                    <Input value={progTitle} onChange={(e) => setProgTitle(e.target.value)} placeholder="e.g. Information Security & Data Privacy" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Category</Label>
                      <select className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs" value={progCategory} onChange={(e) => setProgCategory(e.target.value)}>
                        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Mode</Label>
                      <select className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs" value={progMethod} onChange={(e) => setProgMethod(e.target.value)}>
                        {DELIVERY_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Instructor</Label>
                      <Input value={progInstructor} onChange={(e) => setProgInstructor(e.target.value)} placeholder="HR / Lead" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Hours</Label>
                      <Input type="number" min="1" value={progHours} onChange={(e) => setProgHours(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Pass %</Label>
                      <Input type="number" min="10" max="100" value={passPercentage} onChange={(e) => setPassPercentage(e.target.value)} />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Study Material / Lesson Content *</Label>
                    <Textarea
                      rows={4}
                      value={progDesc}
                      onChange={(e) => setProgDesc(e.target.value)}
                      placeholder="Write key concepts, guidelines, or paste learning links that the employee must study before taking the test..."
                    />
                  </div>

                  {/* Quiz Questions Builder */}
                  <div className="space-y-3 pt-2 border-t">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-bold flex items-center gap-1.5">
                        <ClipboardCheck className="h-3.5 w-3.5 text-[#f87941]" />
                        Assessment Questions ({quizDrafts.length})
                      </Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setQuizDrafts((prev) => [...prev, emptyQuestion(prev.length + 1)])}
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" /> Add Question
                      </Button>
                    </div>

                    {quizDrafts.map((qItem, qIdx) => (
                      <div key={qIdx} className="p-3 rounded-lg border bg-slate-50/50 dark:bg-zinc-900/40 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-muted-foreground">Q{qIdx + 1}</span>
                          {quizDrafts.length > 1 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-rose-500"
                              onClick={() => setQuizDrafts((prev) => prev.filter((_, i) => i !== qIdx))}
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                        <Input
                          placeholder="Enter question..."
                          value={qItem.q}
                          onChange={(e) =>
                            setQuizDrafts((prev) => prev.map((it, i) => (i === qIdx ? { ...it, q: e.target.value } : it)))
                          }
                        />
                        <div className="grid grid-cols-2 gap-2">
                          {qItem.options.map((opt, oIdx) => (
                            <Input
                              key={oIdx}
                              placeholder={`Option ${oIdx + 1}`}
                              value={opt}
                              onChange={(e) =>
                                setQuizDrafts((prev) =>
                                  prev.map((it, i) => {
                                    if (i !== qIdx) return it;
                                    const nextOpts = [...it.options] as [string, string, string, string];
                                    nextOpts[oIdx] = e.target.value;
                                    return { ...it, options: nextOpts };
                                  })
                                )
                              }
                            />
                          ))}
                        </div>
                        <select
                          className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                          value={qItem.correct}
                          onChange={(e) =>
                            setQuizDrafts((prev) => prev.map((it, i) => (i === qIdx ? { ...it, correct: e.target.value } : it)))
                          }
                        >
                          <option value="">-- Select Correct Answer --</option>
                          {qItem.options.filter((o) => o.trim()).map((opt, oIdx) => (
                            <option key={oIdx} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  <Button type="submit" disabled={submitting} className="w-full bg-[#f87941] hover:bg-[#e06634] text-white">
                    <Plus className="h-4 w-4 mr-1.5" /> Create Course & Test
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold">Schedule Live Session</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleScheduleSession} className="space-y-3">
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                    value={sessProgId === 'custom' ? 'custom' : (sessProgId || '')}
                    onChange={(e) => setSessProgId(e.target.value === 'custom' ? 'custom' : Number(e.target.value))}
                  >
                    {programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                    <option value="custom">+ Write Custom Topic...</option>
                  </select>
                  {(sessProgId === 'custom' || programs.length === 0) && (
                    <Input
                      value={sessCustomTopic}
                      onChange={(e) => setSessCustomTopic(e.target.value)}
                      placeholder="Enter custom session topic (e.g. Q4 Security Briefing)"
                    />
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="datetime-local" value={sessStart} onChange={(e) => setSessStart(e.target.value)} />
                    <Input type="datetime-local" value={sessEnd} onChange={(e) => setSessEnd(e.target.value)} />
                  </div>
                  <Input value={sessVenue} onChange={(e) => setSessVenue(e.target.value)} placeholder="Venue / Room (Optional)" />
                  <Input value={sessLink} onChange={(e) => setSessLink(e.target.value)} placeholder="Meeting Link (Optional)" />
                  <Button type="submit" variant="outline" disabled={submitting} className="w-full">
                    <Calendar className="h-4 w-4 mr-1.5" /> Schedule Session
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-7 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold">Company Courses ({programs.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {programs.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">No courses added yet.</p>
                ) : (
                  programs.map((p) => {
                    const assess = assessments.find((a) => Number(a.program_id) === Number(p.id));
                    const qCount = Array.isArray(assess?.questions) ? assess.questions.length : 0;
                    return (
                      <div key={p.id} className="p-4 rounded-xl border flex justify-between items-start gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-sm">{p.title}</h4>
                            <Badge variant="secondary" className="text-[10px]">{p.category || 'Technical'}</Badge>
                            <Badge variant="outline" className="text-[10px]">{qCount} Test Qs</Badge>
                          </div>
                          {p.description && <p className="text-xs text-muted-foreground whitespace-pre-line line-clamp-3">{p.description}</p>}
                          <p className="text-[11px] text-muted-foreground">
                            Instructor: <span className="font-medium text-foreground">{p.instructor || 'Internal'}</span> • {p.duration_hours || 1} hrs • Pass: {assess?.pass_percentage || p.passing_criteria || 70}%
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button size="sm" variant="outline" onClick={() => openEditQuizModal(p)}>
                            Edit Test
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => handleDeleteCourse(p.id)} className="text-rose-500">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold">Scheduled Sessions ({sessions.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {sessions.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">No upcoming sessions scheduled.</p>
                ) : (
                  sessions.map((s) => (
                    <div key={s.id} className="p-3.5 rounded-xl border flex justify-between items-center gap-3">
                      <div className="space-y-1">
                        <p className="font-bold text-sm">{s.training_programs?.title || `Course #${s.program_id}`}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(s.start_date).toLocaleString()} — {new Date(s.end_date).toLocaleTimeString()}
                        </p>
                        <div className="flex gap-3 text-[11px] text-muted-foreground">
                          {s.venue && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {s.venue}</span>}
                          {s.meeting_link && (
                            <a href={s.meeting_link} target="_blank" rel="noreferrer" className="text-[#f87941] flex items-center gap-1 hover:underline">
                              <ExternalLink className="h-3 w-3" /> Join Link
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => openEditSessionModal(s)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteSession(s.id)} className="text-rose-500">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ===================================================================
          ADMIN TAB 3: TEAM SKILLS & CERTIFICATIONS
      ==================================================================== */}
      {isAdmin && activeTab === 'skills' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border bg-slate-50/70 dark:bg-zinc-900/40">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#f87941]" />
              <span className="text-xs font-bold">Select Employee:</span>
            </div>
            <select
              className="w-full sm:w-80 h-9 rounded-lg border border-input bg-background px-3 text-xs font-semibold"
              value={selectedEmpId || ''}
              onChange={(e) => handleEmployeeFocusChange(Number(e.target.value))}
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName} ({emp.designation || 'Staff'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold">Employee Skills ({skills.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAddSkill} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Input placeholder="Skill (e.g. TypeScript)" value={skillName} onChange={(e) => setSkillName(e.target.value)} />
                  <select className="h-9 rounded-md border border-input bg-background px-2 text-xs capitalize" value={skillLevel} onChange={(e) => setSkillLevel(e.target.value)}>
                    {SKILL_LEVELS.map((lvl) => <option key={lvl} value={lvl}>{lvl}</option>)}
                  </select>
                  <div className="flex gap-2">
                    <Input type="number" min="0" placeholder="Yrs" value={skillExp} onChange={(e) => setSkillExp(e.target.value)} className="w-20" />
                    <Button type="submit" disabled={submitting} className="bg-[#f87941] hover:bg-[#e06634] text-white flex-1">Add</Button>
                  </div>
                </form>
                <div className="space-y-2">
                  {skills.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">No skills recorded yet.</p>
                  ) : (
                    skills.map((sk) => (
                      <div key={sk.id} className="flex items-center justify-between p-3 rounded-lg border">
                        <div>
                          <p className="text-sm font-bold">{sk.skill_name}</p>
                          <p className="text-xs text-muted-foreground capitalize">{sk.proficiency_level} • {sk.years_of_experience || 0} yrs exp</p>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteSkill(sk.id)} className="text-rose-500">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base font-bold">Certifications ({certifications.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAddCert} className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Certificate Name *" value={certName} onChange={(e) => setCertName(e.target.value)} />
                    <Input placeholder="Issuing Org *" value={certOrg} onChange={(e) => setCertOrg(e.target.value)} />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Input placeholder="Credential ID" value={certCredId} onChange={(e) => setCertCredId(e.target.value)} />
                    <Input type="date" value={certIssue} onChange={(e) => setCertIssue(e.target.value)} />
                    <Input type="date" value={certExpiry} onChange={(e) => setCertExpiry(e.target.value)} />
                  </div>
                  <Button type="submit" disabled={submitting} variant="outline" className="w-full">
                    <Plus className="h-4 w-4 mr-1.5" /> Add Certification
                  </Button>
                </form>
                <div className="space-y-2">
                  {certifications.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">No certifications recorded.</p>
                  ) : (
                    certifications.map((c) => (
                      <div key={c.id} className="flex items-center justify-between p-3 rounded-lg border">
                        <div>
                          <p className="text-sm font-bold">{c.name}</p>
                          <p className="text-xs text-muted-foreground">{c.issuing_organization} {c.credential_id ? `• ID: ${c.credential_id}` : ''}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          {c.credential_id?.startsWith('CERT-') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openCertificatePreview({
                                  credentialId: c.credential_id,
                                  courseName: c.name,
                                  recipientName: empNameMap.get(Number(c.employee_id)) || `Employee #${c.employee_id}`,
                                  issueDate: c.issue_date || new Date().toISOString().slice(0, 10),
                                })
                              }
                            >
                              View
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => handleDeleteCert(c.id)} className="text-rose-500">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ===================================================================
          EMPLOYEE TAB 1: MY LEARNING (STUDY + PASS TEST -> CERTIFICATE)
      ==================================================================== */}
      {!isAdmin && activeTab === 'my_learning' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-[#f87941]/10 text-[#f87941]"><GraduationCap className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">My Courses</p>
                  <h3 className="text-2xl font-bold">{enrollments.length}</h3>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600"><Clock className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">In Progress</p>
                  <h3 className="text-2xl font-bold">{inProgressCount}</h3>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600"><CheckCircle2 className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Completed</p>
                  <h3 className="text-2xl font-bold">{completedCount}</h3>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5 flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-600"><Award className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Skills & Certs</p>
                  <h3 className="text-2xl font-bold">{skills.length + certifications.length}</h3>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold">Assigned & Enrolled Courses</CardTitle>
                <CardDescription>Read the course material and pass the final test to complete and earn your certificate.</CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => setActiveTab('catalog')}>Browse Catalog</Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {enrollments.length === 0 ? (
                <div className="text-center py-8 space-y-2">
                  <Sparkles className="h-8 w-8 text-[#f87941]/40 mx-auto" />
                  <p className="text-sm text-muted-foreground">You have no courses assigned or enrolled yet.</p>
                  <Button size="sm" onClick={() => setActiveTab('catalog')} className="bg-[#f87941] text-white">Explore Course Catalog</Button>
                </div>
              ) : (
                enrollments.map((en) => {
                  const pct = en.progress_percentage ?? 0;
                  return (
                    <div key={en.id} className="p-4 rounded-xl border space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-sm">{en.training_programs?.title || `Course #${en.program_id}`}</h4>
                            <Badge variant="outline" className={statusBadge(en.status)}>
                              {String(en.status || 'enrolled').replace('_', ' ')}
                            </Badge>
                            {en.enrolment_type === 'assigned' && (
                              <Badge className="bg-[#f87941]/10 text-[#f87941] border border-[#f87941]/20 text-[10px]">
                                Assigned by HR
                              </Badge>
                            )}
                            {en.assessment_score !== null && en.assessment_score !== undefined && (
                              <Badge variant="secondary" className="text-[10px]">Score: {en.assessment_score}%</Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {en.training_programs?.category || 'General'} • {en.training_programs?.duration_hours || 1} hrs •{' '}
                            {en.training_programs?.delivery_method || 'Self-Paced'}
                            {en.certificate_url && ` • Cert ID: ${en.certificate_url}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {en.status !== 'completed' ? (
                            <Button
                              size="sm"
                              onClick={() => openStudyModal(en)}
                              className="bg-[#f87941] hover:bg-[#e06634] text-white"
                            >
                              <PlayCircle className="h-4 w-4 mr-1.5" /> Study & Take Test
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                openCertificatePreview({
                                  credentialId: en.certificate_url || `CERT-${en.id}`,
                                  courseName: en.training_programs?.title || `Course #${en.program_id}`,
                                  recipientName: currentUserFullName,
                                  issueDate: (en.completed_at || new Date().toISOString()).slice(0, 10),
                                  score: en.assessment_score,
                                })
                              }
                            >
                              <Award className="h-4 w-4 mr-1.5 text-[#f87941]" /> View Certificate
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                        <div className="h-full bg-[#f87941] transition-all duration-300" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#f87941]" />
                Upcoming Live Sessions ({sessions.length})
              </CardTitle>
              <CardDescription>Workshops, orientations, and live company training sessions.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">No upcoming live sessions scheduled yet.</p>
              ) : (
                sessions.map((s) => (
                  <div key={s.id} className="p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm">{s.training_programs?.title || `Course #${s.program_id}`}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(s.start_date).toLocaleString()} {s.venue ? `• ${s.venue}` : ''}
                      </p>
                    </div>
                    {s.meeting_link && (
                      <a href={s.meeting_link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#f87941] flex items-center gap-1 hover:underline">
                        <ExternalLink className="h-3.5 w-3.5" /> Join Session
                      </a>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================
          EMPLOYEE TAB 2: COURSE CATALOG
      ==================================================================== */}
      {!isAdmin && activeTab === 'catalog' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-3" />
              <Input
                placeholder="Search courses by title, topic, or instructor..."
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-xs font-medium"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPrograms.length === 0 ? (
              <p className="col-span-full text-center text-sm text-muted-foreground py-10">No courses match your search.</p>
            ) : (
              filteredPrograms.map((p) => {
                const isEnrolled = enrollments.some((e) => Number(e.program_id) === Number(p.id));
                return (
                  <Card key={p.id} className="flex flex-col justify-between">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="secondary" className="text-[10px]">{p.category || 'Technical'}</Badge>
                        <span className="text-[11px] text-muted-foreground font-medium">{p.duration_hours || 1} hrs</span>
                      </div>
                      <CardTitle className="text-base font-bold mt-2">{p.title}</CardTitle>
                      <CardDescription className="text-xs line-clamp-2">{p.description || 'Company training program'}</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-0 space-y-3">
                      <p className="text-[11px] text-muted-foreground">
                        Instructor: <span className="font-semibold text-foreground">{p.instructor || 'Internal'}</span> • {p.delivery_method || 'Self-Paced'}
                      </p>
                      <Button
                        className="w-full bg-[#f87941] hover:bg-[#e06634] text-white"
                        disabled={isEnrolled || submitting}
                        onClick={() => handleEnrollOrAssign(p.id, currentEmployeeId, 'self')}
                      >
                        {isEnrolled ? 'Already Enrolled' : 'Enroll Now'}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ===================================================================
          EMPLOYEE TAB 3: MY SKILLS & CERTIFICATIONS
      ==================================================================== */}
      {!isAdmin && activeTab === 'my_skills' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold">My Skills ({skills.length})</CardTitle>
              <CardDescription>Keep your skill profile up to date for project allocations.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddSkill} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input placeholder="Skill (e.g. React, SQL)" value={skillName} onChange={(e) => setSkillName(e.target.value)} />
                <select className="h-9 rounded-md border border-input bg-background px-2 text-xs capitalize" value={skillLevel} onChange={(e) => setSkillLevel(e.target.value)}>
                  {SKILL_LEVELS.map((lvl) => <option key={lvl} value={lvl}>{lvl}</option>)}
                </select>
                <div className="flex gap-2">
                  <Input type="number" min="0" placeholder="Yrs" value={skillExp} onChange={(e) => setSkillExp(e.target.value)} className="w-20" />
                  <Button type="submit" disabled={submitting} className="bg-[#f87941] hover:bg-[#e06634] text-white flex-1">Add</Button>
                </div>
              </form>
              <div className="space-y-2">
                {skills.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">No skills added yet.</p>
                ) : (
                  skills.map((sk) => (
                    <div key={sk.id} className="flex items-center justify-between p-3 rounded-lg border">
                      <div>
                        <p className="text-sm font-bold">{sk.skill_name}</p>
                        <p className="text-xs text-muted-foreground capitalize">{sk.proficiency_level} • {sk.years_of_experience || 0} yrs exp</p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => handleDeleteSkill(sk.id)} className="text-rose-500">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold">My Certifications ({certifications.length})</CardTitle>
              <CardDescription>Earned company certificates and external certifications.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddCert} className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Input placeholder="Certificate Name *" value={certName} onChange={(e) => setCertName(e.target.value)} />
                  <Input placeholder="Issuing Organization *" value={certOrg} onChange={(e) => setCertOrg(e.target.value)} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <Input placeholder="Credential ID" value={certCredId} onChange={(e) => setCertCredId(e.target.value)} />
                  <Input type="date" value={certIssue} onChange={(e) => setCertIssue(e.target.value)} />
                  <Input type="date" value={certExpiry} onChange={(e) => setCertExpiry(e.target.value)} />
                </div>
                <Button type="submit" disabled={submitting} variant="outline" className="w-full">
                  <Plus className="h-4 w-4 mr-1.5" /> Add External Certification
                </Button>
              </form>
              <div className="space-y-2">
                {certifications.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">No certifications added yet.</p>
                ) : (
                  certifications.map((c) => (
                    <div key={c.id} className="flex items-center justify-between p-3 rounded-lg border">
                      <div>
                        <p className="text-sm font-bold">{c.name}</p>
                        <p className="text-xs text-muted-foreground">{c.issuing_organization} {c.credential_id ? `• ID: ${c.credential_id}` : ''}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        {c.credential_id?.startsWith('CERT-') && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              openCertificatePreview({
                                credentialId: c.credential_id,
                                courseName: c.name,
                                recipientName: currentUserFullName,
                                issueDate: c.issue_date || new Date().toISOString().slice(0, 10),
                              })
                            }
                          >
                            View
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteCert(c.id)} className="text-rose-500">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================
          SHARED TAB: VERIFY CERTIFICATE
      ==================================================================== */}
      {activeTab === 'verify' && (
        <Card className="max-w-2xl mx-auto">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <FileCheck2 className="h-5 w-5 text-[#f87941]" />
              Verify Training Certificate
            </CardTitle>
            <CardDescription>
              Enter a Certificate ID (e.g. CERT-2026-123456) to verify if it was officially issued by {companyBranding.companyName}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleVerifyCertificate} className="flex gap-2">
              <Input
                placeholder="Enter Certificate ID (e.g. CERT-2026-849201)"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                className="font-mono text-xs"
              />
              <Button type="submit" disabled={verifying} className="bg-[#f87941] hover:bg-[#e06634] text-white">
                {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify'}
              </Button>
            </form>

            {verifyResult && (
              verifyResult.valid ? (
                <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-600 font-bold text-sm">
                    <CheckCircle2 className="h-5 w-5" />
                    Valid & Verified Certificate
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div><span className="text-muted-foreground">Certificate ID:</span> <span className="font-mono font-bold">{verifyResult.certificate?.credentialId}</span></div>
                    <div><span className="text-muted-foreground">Recipient:</span> <span className="font-bold">{verifyResult.certificate?.recipientName}</span></div>
                    <div><span className="text-muted-foreground">Course:</span> <span className="font-bold">{verifyResult.certificate?.courseName}</span></div>
                    <div><span className="text-muted-foreground">Issued By:</span> <span className="font-bold">{verifyResult.branding?.companyName}</span></div>
                    <div><span className="text-muted-foreground">Issue Date:</span> <span className="font-semibold">{verifyResult.certificate?.issueDate || '—'}</span></div>
                    <div><span className="text-muted-foreground">Status:</span> <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20">Verified</Badge></div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/5 flex items-center gap-2 text-rose-600 text-sm font-semibold">
                  <ShieldAlert className="h-5 w-5 shrink-0" />
                  {verifyResult.message || 'Certificate ID not found or invalid.'}
                </div>
              )
            )}
          </CardContent>
        </Card>
      )}

      {/* ===================================================================
          MODAL: STUDY MATERIAL & ASSESSMENT TEST (EMPLOYEE)
      ==================================================================== */}
      <Dialog open={Boolean(learningEnrollment)} onOpenChange={(open) => !open && setLearningEnrollment(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              {learningEnrollment?.training_programs?.title || 'Course Learning'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {learningStep === 'study'
                ? 'Step 1 of 2: Read the course material carefully before taking the assessment.'
                : learningStep === 'quiz'
                  ? `Step 2 of 2: Pass with at least ${activeAssessment?.pass_percentage || learningEnrollment?.training_programs?.passing_criteria || 70}% to earn your certificate.`
                  : 'Assessment Result'}
            </DialogDescription>
          </DialogHeader>

          {learningStep === 'study' && (
            <div className="space-y-4 pt-2">
              <div className="p-4 rounded-xl border bg-slate-50/70 dark:bg-zinc-900/50 space-y-2">
                <div className="text-xs font-bold text-[#f87941] uppercase tracking-wider">Course Study Material</div>
                <p className="text-sm whitespace-pre-line leading-relaxed">
                  {learningEnrollment?.training_programs?.description || 'No study material provided.'}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setLearningEnrollment(null)}>Close</Button>
                <Button onClick={handleProceedToQuiz} className="bg-[#f87941] hover:bg-[#e06634] text-white">
                  I Have Studied — Start Test
                </Button>
              </div>
            </div>
          )}

          {learningStep === 'quiz' && (
            <div className="space-y-4 pt-2">
              {!activeAssessment || !Array.isArray(activeAssessment.questions) || activeAssessment.questions.length === 0 ? (
                <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs text-amber-700 dark:text-amber-400">
                  No test questions have been configured for this course yet. Please ask your HR / Admin to add test questions.
                </div>
              ) : (
                <>
                  {activeAssessment.questions.map((q: any, idx: number) => {
                    const qKey = q.id !== undefined ? String(q.id) : String(idx);
                    return (
                      <div key={qKey} className="p-3.5 rounded-xl border space-y-2">
                        <p className="text-sm font-bold">
                          {idx + 1}. {q.q}
                        </p>
                        <div className="space-y-1.5">
                          {(q.options || []).map((opt: string, oIdx: number) => (
                            <label
                              key={oIdx}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                                quizAnswers[qKey] === opt
                                  ? 'border-[#f87941] bg-[#f87941]/10 font-semibold'
                                  : 'hover:bg-accent/50'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`q-${qKey}`}
                                value={opt}
                                checked={quizAnswers[qKey] === opt}
                                onChange={() => setQuizAnswers((prev) => ({ ...prev, [qKey]: opt }))}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex justify-between pt-2">
                    <Button variant="outline" onClick={() => setLearningStep('study')}>Back to Study Material</Button>
                    <Button
                      onClick={handleSubmitAssessment}
                      disabled={submitting}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
                      Submit Test
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}

          {learningStep === 'result' && assessmentResult && (
            <div className="space-y-4 pt-2 text-center">
              {assessmentResult.passed ? (
                <div className="p-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 space-y-3">
                  <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
                  <h3 className="text-xl font-bold text-emerald-600">Congratulations! You Passed</h3>
                  <p className="text-sm text-muted-foreground">
                    Score: <span className="font-bold text-foreground">{assessmentResult.score}%</span> ({assessmentResult.correctCount}/{assessmentResult.totalQuestions} correct)
                  </p>
                  <p className="text-xs font-mono">Certificate ID: {assessmentResult.credentialId}</p>
                  <div className="flex justify-center gap-2 pt-2">
                    <Button
                      onClick={() => {
                        const certId = assessmentResult.credentialId;
                        const courseName = learningEnrollment?.training_programs?.title || 'Training Course';
                        setLearningEnrollment(null);
                        openCertificatePreview({
                          credentialId: certId,
                          courseName,
                          recipientName: currentUserFullName,
                          issueDate: new Date().toISOString().slice(0, 10),
                          score: assessmentResult.score,
                        });
                      }}
                      className="bg-[#f87941] hover:bg-[#e06634] text-white"
                    >
                      <Award className="h-4 w-4 mr-1.5" /> View & Print Certificate
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-2xl border border-rose-500/30 bg-rose-500/5 space-y-3">
                  <ShieldAlert className="h-12 w-12 text-rose-500 mx-auto" />
                  <h3 className="text-xl font-bold text-rose-600">Not Passed Yet</h3>
                  <p className="text-sm text-muted-foreground">{assessmentResult.message}</p>
                  <div className="flex justify-center gap-2 pt-2">
                    <Button variant="outline" onClick={() => setLearningStep('study')}>Review Material</Button>
                    <Button onClick={() => { setQuizAnswers({}); setLearningStep('quiz'); }} className="bg-[#f87941] text-white">
                      Retry Test
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ===================================================================
          MODAL: EDIT ASSESSMENT QUIZ (ADMIN)
      ==================================================================== */}
      <Dialog open={Boolean(quizEditProgram)} onOpenChange={(open) => !open && setQuizEditProgram(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Edit Assessment: {quizEditProgram?.title}</DialogTitle>
            <DialogDescription className="text-xs">Configure passing percentage and test questions.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Label className="text-xs font-semibold">Passing %:</Label>
                <Input type="number" min="10" max="100" value={editPassPct} onChange={(e) => setEditPassPct(e.target.value)} className="w-24 h-8" />
              </div>
              <Button size="sm" variant="outline" onClick={() => setEditQuizDrafts((prev) => [...prev, emptyQuestion(prev.length + 1)])}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Add Question
              </Button>
            </div>
            {editQuizDrafts.map((qItem, qIdx) => (
              <div key={qIdx} className="p-3 rounded-lg border space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold">Q{qIdx + 1}</span>
                  {editQuizDrafts.length > 1 && (
                    <Button size="sm" variant="ghost" className="h-6 text-rose-500" onClick={() => setEditQuizDrafts((p) => p.filter((_, i) => i !== qIdx))}>
                      Remove
                    </Button>
                  )}
                </div>
                <Input
                  placeholder="Question"
                  value={qItem.q}
                  onChange={(e) => setEditQuizDrafts((p) => p.map((it, i) => (i === qIdx ? { ...it, q: e.target.value } : it)))}
                />
                <div className="grid grid-cols-2 gap-2">
                  {qItem.options.map((opt, oIdx) => (
                    <Input
                      key={oIdx}
                      placeholder={`Option ${oIdx + 1}`}
                      value={opt}
                      onChange={(e) =>
                        setEditQuizDrafts((p) =>
                          p.map((it, i) => {
                            if (i !== qIdx) return it;
                            const nextOpts = [...it.options] as [string, string, string, string];
                            nextOpts[oIdx] = e.target.value;
                            return { ...it, options: nextOpts };
                          })
                        )
                      }
                    />
                  ))}
                </div>
                <select
                  className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                  value={qItem.correct}
                  onChange={(e) => setEditQuizDrafts((p) => p.map((it, i) => (i === qIdx ? { ...it, correct: e.target.value } : it)))}
                >
                  <option value="">-- Select Correct Answer --</option>
                  {qItem.options.filter((o) => o.trim()).map((opt, oIdx) => (
                    <option key={oIdx} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setQuizEditProgram(null)}>Cancel</Button>
              <Button onClick={handleSaveQuizForProgram} disabled={submitting} className="bg-[#f87941] text-white">Save Test</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===================================================================
          MODAL: EDIT SCHEDULED SESSION (ADMIN)
      ==================================================================== */}
      <Dialog open={Boolean(editingSession)} onOpenChange={(open) => !open && setEditingSession(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Edit Scheduled Session</DialogTitle>
            <DialogDescription className="text-xs">Update the topic, date/time, venue, or meeting link.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateSession} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Course / Topic</Label>
              <select
                className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
                value={editSessProgId === 'custom' ? 'custom' : (editSessProgId || '')}
                onChange={(e) => setEditSessProgId(e.target.value === 'custom' ? 'custom' : Number(e.target.value))}
              >
                {programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                <option value="custom">+ Write New Custom Topic...</option>
              </select>
            </div>
            {editSessProgId === 'custom' && (
              <Input
                value={editSessCustomTopic}
                onChange={(e) => setEditSessCustomTopic(e.target.value)}
                placeholder="Enter custom session topic"
              />
            )}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Start</Label>
                <Input type="datetime-local" value={editSessStart} onChange={(e) => setEditSessStart(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">End</Label>
                <Input type="datetime-local" value={editSessEnd} onChange={(e) => setEditSessEnd(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Venue / Room</Label>
              <Input value={editSessVenue} onChange={(e) => setEditSessVenue(e.target.value)} placeholder="Venue / Room (Optional)" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Meeting Link</Label>
              <Input value={editSessLink} onChange={(e) => setEditSessLink(e.target.value)} placeholder="Meeting Link (Optional)" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingSession(null)}>Cancel</Button>
              <Button type="submit" disabled={submitting} className="bg-[#f87941] hover:bg-[#e06634] text-white">Save Changes</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================================================================
          MODAL: BRANDED OFFICIAL CERTIFICATE (A4 LANDSCAPE CORPORATE DESIGN)
      ==================================================================== */}
      <Dialog open={Boolean(activeCertificate)} onOpenChange={(open) => !open && setActiveCertificate(null)}>
        <DialogContent className="max-w-4xl p-4 sm:p-6">
          <div className="flex items-center justify-between no-print pb-2">
            <span className="text-xs font-semibold text-muted-foreground">Official A4 Landscape Certificate Preview</span>
            <Button
              size="sm"
              onClick={handleDownloadCertificatePdf}
              disabled={downloadingCert}
              className="bg-[#f87941] hover:bg-[#e06634] text-white"
            >
              {downloadingCert ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Award className="h-4 w-4 mr-1.5" />}
              Download PDF
            </Button>
          </div>

          {activeCertificate && (
            <div
              id="certificatePrintArea"
              className="relative bg-[#FFFEFA] text-slate-900 p-8 md:p-10 border-[6px] border-[#071A4D] shadow-inner text-center flex flex-col justify-between min-h-[480px]"
            >
              {/* Inner Gold Ornamental Frame */}
              <div className="pointer-events-none absolute inset-2.5 border-2 border-[#C59B27]" />

              {/* Top: Company Logo & Name */}
              <div className="relative z-10 flex flex-col items-center gap-2 pt-2">
                <div className="flex items-center justify-center gap-3">
                  {activeCertificate.branding?.logoUrl && (
                    <img
                      src={activeCertificate.branding.logoUrl}
                      alt={activeCertificate.branding.companyName}
                      className="h-12 w-12 object-contain"
                    />
                  )}
                  <h2 className="text-lg md:text-xl font-extrabold uppercase tracking-[0.2em] text-[#071A4D]">
                    {activeCertificate.branding?.companyName || 'Company'}
                  </h2>
                </div>
                <div className="w-24 h-0.5 bg-[#C59B27] mt-1" />
              </div>

              {/* Center: Title, Recipient & Course */}
              <div className="relative z-10 space-y-4 my-4">
                <div className="space-y-1">
                  <h1 className="text-3xl md:text-4xl font-serif font-bold tracking-[0.12em] text-[#071A4D] uppercase">
                    Certificate
                  </h1>
                  <p className="text-xs uppercase tracking-[0.35em] text-[#B8860B] font-bold">
                    of Completion
                  </p>
                </div>

                <p className="text-xs italic text-slate-500 pt-1">This certificate is proudly presented to</p>

                <div className="inline-block border-b-2 border-[#C59B27]/70 pb-1.5 px-10">
                  <h3 className="text-3xl md:text-4xl font-serif font-bold text-[#071A4D]">
                    {activeCertificate.recipientName}
                  </h3>
                </div>

                <div className="space-y-1.5 max-w-xl mx-auto pt-1">
                  <p className="text-xs text-slate-600">
                    for successfully completing the corporate training program &amp; passing the required assessment for
                  </p>
                  <p className="text-base md:text-lg font-extrabold text-slate-900 leading-snug">
                    {activeCertificate.courseName}
                  </p>
                  {activeCertificate.score !== undefined && activeCertificate.score !== null && (
                    <span className="inline-block text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-0.5 rounded-full">
                      Assessment Score: {activeCertificate.score}%
                    </span>
                  )}
                </div>
              </div>

              {/* Bottom: Issue Date / ID, Stamp, Authorized Signature */}
              <div className="relative z-10 grid grid-cols-3 gap-4 items-end pt-4 border-t border-slate-200/80 text-xs">
                <div className="text-left space-y-1">
                  <p className="text-slate-500 whitespace-nowrap">
                    Issue Date:{' '}
                    <span className="font-bold text-slate-800">
                      {new Date(activeCertificate.issueDate).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </p>
                  <p className="text-slate-500 whitespace-nowrap">
                    Certificate ID:{' '}
                    <span className="font-mono font-bold text-[#071A4D]">{activeCertificate.credentialId}</span>
                  </p>
                </div>

                <div className="flex justify-center items-center">
                  {activeCertificate.branding?.stampUrl && (
                    <img
                      src={activeCertificate.branding.stampUrl}
                      alt="Company Stamp"
                      className="h-16 w-16 object-contain"
                    />
                  )}
                </div>

                <div className="text-center flex flex-col items-center">
                  {activeCertificate.branding?.signatureUrl && (
                    <img
                      src={activeCertificate.branding.signatureUrl}
                      alt="Authorized Signature"
                      className="h-10 max-w-[130px] object-contain mb-1"
                    />
                  )}
                  <div className="border-t border-slate-400 w-44 pt-1">
                    <p className="font-bold text-slate-900">{activeCertificate.branding?.signatoryName || 'Authorized Signatory'}</p>
                    <p className="text-[10px] text-slate-500">{activeCertificate.branding?.signatoryTitle || 'HR & L&D Director'}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
