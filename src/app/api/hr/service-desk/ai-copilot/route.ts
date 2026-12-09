import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor } from '@/server/supabase/route-helpers';
import { callGroqAiEngine } from '@/server/ai/groq-client';

const DEFAULT_KB_SUMMARY = [
  'KB-101 [Payroll & Benefits]: Salary tax deduction (TDS) is computed based on selected tax regime (New vs Old) and investment declarations submitted before January 31st.',
  'KB-102 [Leave & Attendance]: Employees can carry forward up to 10 earned leave days into the next calendar year. Unused casual leaves lapse on December 31st.',
  'KB-103 [Workplace & IT]: Full-time employees can request a laptop upgrade every 3 years. Remote work allowance claims can be submitted monthly under Reimbursements.',
  'KB-104 [Grievance & HR Policy]: All workplace harassment complaints are confidential and investigated by the Internal Complaints Committee (ICC) within 48 hours.',
];

export const POST = withApiHandler(async (request, context) => {
  const { query, kbArticles } = await request.json();
  const trimmedQuery = typeof query === 'string' ? query.trim() : '';
  if (!trimmedQuery) {
    throw new BadRequestError('query is required');
  }

  const tenantId = context.auth?.user.tenantId;
  const accessToken = context.auth?.accessToken;
  if (!tenantId || !accessToken) {
    throw new BadRequestError('Authorization and tenant info required');
  }

  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(accessToken).catch(() => null);

  // Gather live HR context in parallel
  const [kbRes, policyRes, ticketsRes, companyRes] = await Promise.all([
    supabase
      .from('hr_kb_articles')
      .select('article_number, category, title, content')
      .eq('tenant_id', tenantId)
      .limit(20),
    supabase
      .from('attendance_policies')
      .select('standard_hours, grace_period_late_minutes, overtime_eligibility')
      .eq('tenant_id', tenantId)
      .eq('is_default', true)
      .maybeSingle(),
    actor?.authUserId
      ? supabase
          .from('hr_service_tickets')
          .select('ticket_number, category, subject, status, priority')
          .eq('tenant_id', tenantId)
          .eq('user_id', actor.authUserId)
          .order('created_at', { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [] }),
    supabase
      .from('company_settings')
      .select('company_name')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
  ]);

  const dbKbList = (kbRes.data || []).map(
    (k: any) => `${k.article_number || 'KB'} [${k.category}]: ${k.title} — ${k.content}`
  );
  const passedKbList = Array.isArray(kbArticles)
    ? kbArticles.slice(0, 10).map((k: any) => `${k.articleNumber || 'KB'} [${k.category}]: ${k.title} — ${k.content}`)
    : [];
  const kbContext =
    dbKbList.length > 0
      ? dbKbList.join('\n')
      : passedKbList.length > 0
        ? passedKbList.join('\n')
        : DEFAULT_KB_SUMMARY.join('\n');

  const ticketsSummary =
    (ticketsRes.data || []).length > 0
      ? (ticketsRes.data || [])
          .map((t: any) => `- ${t.ticket_number} (${t.category}, ${t.status}, ${t.priority}): ${t.subject}`)
          .join('\n')
      : 'None';

  const policy = policyRes.data;
  const companyName = companyRes.data?.company_name || 'the company';

  const prompt = `You are the AI HR Copilot & Assistant for ${companyName}.
Answer the employee's question clearly, accurately, and concisely using the HR context below. If the policy is not specified in the context, give practical standard HR guidance and mention that they can raise an HR Service Desk ticket for confirmation.

Question: "${trimmedQuery}"

HR Knowledge Base:
${kbContext}

Attendance Policy:
- Standard Hours: ${policy?.standard_hours ?? 9} hrs/day
- Late Grace Period: ${policy?.grace_period_late_minutes ?? 15} mins
- Overtime Eligible: ${policy?.overtime_eligibility ? 'Yes' : 'No'}

Escalation SLAs:
- L1 Helpdesk Agent: 12 hrs | L2 HR Manager: 24 hrs | L3 VP & HR Director: 48 hrs

User's Recent HR Tickets:
${ticketsSummary}`;

  // 1. Try Groq AI Engine
  const groqRes = await callGroqAiEngine({
    prompt,
    complexity: 'simple',
    temperature: 0.2,
    useCache: false,
  });

  let answer = groqRes.answer;
  let highlights: string[] = Array.isArray(groqRes.json?.highlights) ? groqRes.json.highlights : [];
  let modelUsed = groqRes.modelUsed;
  let provider = 'groq';

  // 2. Fallback to Gemini if Groq returned local fallback
  const isLocalFallback =
    !answer ||
    modelUsed === 'Fallback Local Engine' ||
    modelUsed === 'Native Preprocessed Engine';

  if (isLocalFallback) {
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_KEY;
    if (geminiKey) {
      try {
        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 350 },
            }),
          }
        );
        if (gRes.ok) {
          const gData = await gRes.json();
          const gText = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (gText) {
            answer = gText.trim();
            modelUsed = 'gemini-3.5-flash-lite';
            provider = 'gemini';
          }
        }
      } catch (err) {
        console.warn('HR Copilot Gemini fallback failed:', err);
      }
    }
  }

  return NextResponse.json({
    success: true,
    answer,
    highlights,
    modelUsed,
    provider,
    timestamp: new Date().toISOString(),
  });
}, { requireAuth: true });

