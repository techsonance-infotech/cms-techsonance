import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, ForbiddenError } from '@/server/http/errors';
import { getAdminRouteSupabase, resolveActorUuid } from '@/server/supabase/route-helpers';
import { normalizeAppRole } from '@/server/auth/rbac';

export const GET = withApiHandler(async (_request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const normalizedRole = normalizeAppRole(user.role);
  const rawRole = (user.rawRole || user.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');

  const isSuperAdminOrAdmin =
    normalizedRole === 'SuperAdmin' ||
    normalizedRole === 'Admin' ||
    ['superadmin', 'super_admin', 'admin', 'hr_manager', 'hr_executive', 'owner', 'tenant_owner', 'accountant', 'finance'].includes(rawRole);

  const canApprove =
    isSuperAdminOrAdmin ||
    normalizedRole === 'Manager' ||
    ['manager', 'project_manager'].includes(rawRole);

  const supabase = getAdminRouteSupabase();

  let query = supabase
    .from('travel_requests')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (!canApprove) {
    const actorUuid = await resolveActorUuid(context, supabase);
    if (!actorUuid) {
      return NextResponse.json({
        success: true,
        data: [],
        canApprove,
        userRole: rawRole || normalizedRole,
      });
    }
    query = query.eq('employee_id', actorUuid);
  }

  const { data: requests, error } = await query;
  if (error) throw error;

  return NextResponse.json({
    success: true,
    data: requests || [],
    canApprove,
    userRole: rawRole || normalizedRole,
  });
}, { requireAuth: true });

export const POST = withApiHandler(async (request, context) => {
  const tenantId = context.auth?.user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const body = await request.json();
  const { destination, purpose, departureDate, returnDate, visaRequired, advanceAmount } = body;

  if (!destination || !purpose || !departureDate || !returnDate) {
    throw new BadRequestError('Missing required travel request parameters');
  }

  const supabase = getAdminRouteSupabase();
  const actorUuid = await resolveActorUuid(context, supabase);
  if (!actorUuid) throw new BadRequestError('User identity could not be verified');

  const parsedAdvance = Number(advanceAmount || 0);

  const { data, error } = await supabase
    .from('travel_requests')
    .insert({
      tenant_id: tenantId,
      employee_id: actorUuid,
      destination: String(destination).trim(),
      purpose: String(purpose).trim(),
      departure_date: departureDate,
      return_date: returnDate,
      status: 'Pending',
      visa_required: !!visaRequired,
      visa_status: visaRequired ? 'Pending' : 'N/A',
      advance_amount: Number.isFinite(parsedAdvance) ? parsedAdvance : 0,
      advance_status: parsedAdvance > 0 ? 'Requested' : 'N/A',
    })
    .select('*')
    .single();

  if (error) throw error;

  return NextResponse.json({ success: true, data }, { status: 201 });
}, { requireAuth: true });

export const PUT = withApiHandler(async (request, context) => {
  const user = context.auth!.user;
  const tenantId = user.tenantId;
  if (!tenantId) throw new BadRequestError('Tenant context missing');

  const normalizedRole = normalizeAppRole(user.role);
  const rawRole = (user.rawRole || user.role || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  const canApprove =
    normalizedRole === 'SuperAdmin' ||
    normalizedRole === 'Admin' ||
    normalizedRole === 'Manager' ||
    ['superadmin', 'super_admin', 'admin', 'hr_manager', 'hr_executive', 'owner', 'tenant_owner', 'accountant', 'finance', 'manager', 'project_manager'].includes(rawRole);

  if (!canApprove) {
    throw new ForbiddenError('Only managers or admins can approve or reject pre-trip requests');
  }

  const body = await request.json();
  const { requestId, status, visaStatus, advanceStatus } = body;

  if (!requestId) {
    throw new BadRequestError('Missing requestId parameter');
  }

  const supabase = getAdminRouteSupabase();

  const updateFields: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };
  if (status) updateFields.status = status;
  if (visaStatus) updateFields.visa_status = visaStatus;
  if (advanceStatus) updateFields.advance_status = advanceStatus;

  const { data, error } = await supabase
    .from('travel_requests')
    .update(updateFields)
    .eq('id', requestId)
    .eq('tenant_id', tenantId)
    .select('*')
    .single();

  if (error) throw error;

  return NextResponse.json({ success: true, data });
}, { requireAuth: true });
