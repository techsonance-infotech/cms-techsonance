import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, resolveTenantId } from '@/server/supabase/route-helpers';

async function loadTenantBranding(supabase: any, tenantId: string) {
  const { data: settings } = await supabase
    .from('company_settings')
    .select('company_name, logo_url, stamp_url, digital_signature_url, signatory_name, signatory_title')
    .eq('tenant_id', tenantId)
    .limit(1)
    .maybeSingle();

  let ws: any = {};
  try {
    const fs = await import('fs/promises');
    const path = await import('path');
    const raw = await fs.readFile(path.join(process.cwd(), 'src/app/api/workspace-settings/settings.json'), 'utf-8');
    const allWs = JSON.parse(raw);
    ws = allWs[tenantId] || {};
  } catch {}

  return {
    companyName: settings?.company_name || 'Company',
    logoUrl: settings?.logo_url || ws.logoUrl || null,
    stampUrl: (settings?.stamp_url && settings.stamp_url !== '/branding/tenant-stamp.png' ? settings.stamp_url : null) || ws.stampUrl || null,
    signatureUrl: (settings?.digital_signature_url && settings.digital_signature_url !== '/branding/tenant-signature.png' ? settings.digital_signature_url : null) || ws.digitalSignatureUrl || null,
    signatoryName: settings?.signatory_name || ws.signatoryName || 'Authorized Signatory',
    signatoryTitle: settings?.signatory_title || ws.signatoryTitle || 'HR & L&D Director',
  };
}

export const POST = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant credentials required');

  const body = await request.json();
  const { enrollmentId, programId, answers } = body;

  if (!enrollmentId || !programId || !answers || typeof answers !== 'object') {
    throw new BadRequestError('enrollmentId, programId, and answers are required');
  }

  // 1. Verify enrollment exists
  const { data: enrollment, error: enErr } = await supabase
    .from('training_enrollments')
    .select('*, training_programs(*)')
    .eq('id', Number(enrollmentId))
    .eq('tenant_id', tenantId)
    .single();

  if (enErr || !enrollment) {
    throw new NotFoundError('Enrollment not found');
  }

  // 2. Load assessment for this program
  const { data: assessments } = await supabase
    .from('training_assessments')
    .select('*')
    .eq('program_id', Number(programId))
    .eq('tenant_id', tenantId)
    .order('id', { ascending: false })
    .limit(1);

  const assessment = assessments?.[0];
  const questions: any[] = Array.isArray(assessment?.questions) ? assessment.questions : [];
  const passPercentage = Number(assessment?.pass_percentage || enrollment.training_programs?.passing_criteria || 70);

  if (questions.length === 0) {
    throw new BadRequestError('No assessment questions configured for this course yet. Please ask HR/Admin to add test questions.');
  }

  // 3. Grade answers server-side
  let correctCount = 0;
  questions.forEach((q: any, idx: number) => {
    const qKey = q.id !== undefined ? String(q.id) : String(idx);
    const userAnswer = answers[qKey] ?? answers[idx];
    if (userAnswer && String(userAnswer).trim() === String(q.correct).trim()) {
      correctCount++;
    }
  });

  const score = Math.round((correctCount / questions.length) * 100);
  const passed = score >= passPercentage;
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  if (!passed) {
    const { data: updatedFail } = await supabase
      .from('training_enrollments')
      .update({
        status: 'in_progress',
        progress_percentage: Math.max(enrollment.progress_percentage || 50, 50),
        assessment_score: score,
        updated_at: nowIso,
      })
      .eq('id', enrollment.id)
      .eq('tenant_id', tenantId)
      .select('*, training_programs(*)')
      .single();

    return NextResponse.json({
      passed: false,
      score,
      correctCount,
      totalQuestions: questions.length,
      passPercentage,
      enrollment: updatedFail,
      message: `You scored ${score}% (${correctCount}/${questions.length}). Minimum ${passPercentage}% required to pass.`,
    });
  }

  // 4. Passed! Check if certificate already exists for this enrollment or generate a new unique Credential ID
  const branding = await loadTenantBranding(supabase, tenantId);
  const existingCode =
    typeof enrollment.certificate_url === 'string' && enrollment.certificate_url.startsWith('CERT-')
      ? enrollment.certificate_url
      : null;
  const credentialId =
    existingCode ||
    `CERT-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

  // Upsert / Insert into certifications table if not already present
  let certificateRecord: any = null;
  if (existingCode) {
    const { data: existingCert } = await supabase
      .from('certifications')
      .select('*')
      .eq('credential_id', existingCode)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    certificateRecord = existingCert;
  }

  if (!certificateRecord) {
    const { data: newCert, error: certErr } = await supabase
      .from('certifications')
      .insert({
        tenant_id: tenantId,
        employee_id: enrollment.employee_id,
        name: enrollment.training_programs?.title || `Course #${programId}`,
        issuing_organization: branding.companyName,
        credential_id: credentialId,
        issue_date: todayStr,
        expiry_date: null,
        verification_status: 'verified',
      })
      .select()
      .single();

    if (certErr) {
      console.warn('Certificate insert warning:', certErr.message);
    } else {
      certificateRecord = newCert;
    }
  }

  // 5. Mark enrollment as completed (100%)
  const { data: updatedPass, error: upErr } = await supabase
    .from('training_enrollments')
    .update({
      status: 'completed',
      progress_percentage: 100,
      assessment_score: score,
      completed_at: nowIso,
      certificate_url: credentialId,
      updated_at: nowIso,
    })
    .eq('id', enrollment.id)
    .eq('tenant_id', tenantId)
    .select('*, training_programs(*)')
    .single();

  if (upErr) throw new BadRequestError(upErr.message);

  return NextResponse.json({
    passed: true,
    score,
    correctCount,
    totalQuestions: questions.length,
    passPercentage,
    credentialId,
    certificate: certificateRecord,
    branding,
    enrollment: updatedPass,
    message: `Congratulations! You passed with ${score}% and earned certificate ${credentialId}.`,
  });
}, { requireAuth: true });

