import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError } from '@/server/http/errors';
import { getAdminRouteSupabase, resolveTenantId } from '@/server/supabase/route-helpers';

async function resolveOrCreateProgramId(
  supabase: ReturnType<typeof getAdminRouteSupabase>,
  tenantId: string,
  programId: unknown,
  customTopic: unknown
): Promise<number | undefined> {
  if (programId) return Number(programId);
  if (typeof customTopic === 'string' && customTopic.trim()) {
    const { data: newProg, error: progErr } = await supabase
      .from('training_programs')
      .insert({
        tenant_id: tenantId,
        title: customTopic.trim(),
        category: 'Live Session',
        delivery_method: 'Live Online',
        duration_hours: 1,
        instructor: 'Internal',
      })
      .select('id')
      .single();

    if (progErr || !newProg) {
      throw new BadRequestError(progErr?.message || 'Failed to create custom session topic');
    }
    return newProg.id;
  }
  return undefined;
}

export const GET = withApiHandler(async (_request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant credentials required');

  const { data, error } = await supabase
    .from('training_sessions')
    .select('*, training_programs(*), training_instructors(*)')
    .eq('tenant_id', tenantId)
    .order('start_date', { ascending: true });

  if (error) throw new BadRequestError(error.message);
  return NextResponse.json(data);
}, { requireAuth: true });

export const POST = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant credentials required');

  const body = await request.json();
  const { programId, customTopic, trainerId, startDate, endDate, venue, meetingLink, capacity, waitlistLimit } = body;

  const resolvedProgramId = await resolveOrCreateProgramId(supabase, tenantId, programId, customTopic);
  if (!resolvedProgramId || !startDate || !endDate) {
    throw new BadRequestError('Course or custom topic, startDate, and endDate are required');
  }

  const { data, error } = await supabase
    .from('training_sessions')
    .insert({
      tenant_id: tenantId,
      program_id: resolvedProgramId,
      trainer_id: trainerId || null,
      start_date: startDate,
      end_date: endDate,
      venue: venue || null,
      meeting_link: meetingLink || null,
      capacity: capacity || 20,
      waitlist_limit: waitlistLimit || 5,
      status: 'scheduled',
    })
    .select('*, training_programs(*), training_instructors(*)')
    .single();

  if (error) throw new BadRequestError(error.message);
  return NextResponse.json(data);
}, { requireAuth: true });

export const PUT = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant credentials required');

  const body = await request.json();
  const { id, programId, customTopic, startDate, endDate, venue, meetingLink } = body;
  if (!id) throw new BadRequestError('id is required');

  const resolvedProgramId = await resolveOrCreateProgramId(supabase, tenantId, programId, customTopic);

  const updatePayload: Record<string, any> = {};
  if (resolvedProgramId !== undefined) updatePayload.program_id = resolvedProgramId;
  if (startDate !== undefined) updatePayload.start_date = startDate;
  if (endDate !== undefined) updatePayload.end_date = endDate;
  if (venue !== undefined) updatePayload.venue = venue || null;
  if (meetingLink !== undefined) updatePayload.meeting_link = meetingLink || null;

  const { data, error } = await supabase
    .from('training_sessions')
    .update(updatePayload)
    .eq('id', Number(id))
    .eq('tenant_id', tenantId)
    .select('*, training_programs(*), training_instructors(*)')
    .single();

  if (error) throw new BadRequestError(error.message);
  return NextResponse.json(data);
}, { requireAuth: true });

export const DELETE = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant credentials required');

  const searchParams = new URL(request.url).searchParams;
  const id = searchParams.get('id');
  if (!id) throw new BadRequestError('id is required');

  const { error } = await supabase
    .from('training_sessions')
    .delete()
    .eq('id', Number(id))
    .eq('tenant_id', tenantId);

  if (error) throw new BadRequestError(error.message);
  return NextResponse.json({ success: true });
}, { requireAuth: true });
