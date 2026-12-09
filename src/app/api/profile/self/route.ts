import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { getAdminRouteSupabase, getCurrentSupabaseActor, resolveTenantId } from '@/server/supabase/route-helpers';

const selfProfileUpdateSchema = z.object({
  phone: z
    .string()
    .trim()
    .max(30)
    .optional()
    .nullable(),
  emergencyContactName: z.string().trim().max(150).optional().nullable(),
  emergencyContactRelationship: z.string().trim().max(80).optional().nullable(),
  emergencyContactPhone: z.string().trim().max(30).optional().nullable(),
  emergencyContactAddress: z.string().trim().max(300).optional().nullable(),
});

async function resolveSelfEmployee(supabase: any, tenantId: string, user: any, accessToken?: string | null) {
  const actor = accessToken ? await getCurrentSupabaseActor(accessToken).catch(() => null) : null;
  const authUserId = actor?.authUserId || user?.providerUserId || null;

  let query = supabase.from('employees').select('*').eq('tenant_id', tenantId);
  if (authUserId) {
    query = query.eq('user_id', authUserId);
  } else if (typeof user?.id === 'number') {
    query = query.eq('id', user.id);
  }

  const { data: emp } = await query.maybeSingle();
  return { emp, authUserId };
}

export const GET = withApiHandler(async (_request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const user = context.auth?.user;
  const { emp, authUserId } = await resolveSelfEmployee(supabase, tenantId, user, context.auth?.accessToken);

  let reportingManager: { name: string; designation?: string | null; email?: string | null } | null = null;
  if (emp?.reporting_manager_id) {
    const { data: mgrEmp } = await supabase
      .from('employees')
      .select('id, user_id, designation')
      .eq('id', emp.reporting_manager_id)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (mgrEmp?.user_id) {
      const { data: mgrUser } = await supabase
        .from('users')
        .select('first_name, last_name, email')
        .eq('id', mgrEmp.user_id)
        .maybeSingle();

      if (mgrUser) {
        reportingManager = {
          name: `${mgrUser.first_name || ''} ${mgrUser.last_name || ''}`.trim() || mgrUser.email,
          designation: mgrEmp.designation || null,
          email: mgrUser.email || null,
        };
      }
    }
  }

  let assignedProjects: Array<{ id: number; name: string; status?: string; role?: string | null }> = [];
  if (authUserId) {
    const { data: memberships } = await supabase
      .from('project_members')
      .select('project_id, role')
      .eq('user_id', authUserId);

    const projectIds = (memberships || []).map((m: any) => m.project_id).filter(Boolean);
    if (projectIds.length > 0) {
      const { data: projs } = await supabase
        .from('projects')
        .select('id, name, status')
        .eq('tenant_id', tenantId)
        .in('id', projectIds);

      assignedProjects = (projs || []).map((p: any) => {
        const mem = (memberships || []).find((m: any) => m.project_id === p.id);
        return {
          id: p.id,
          name: p.name,
          status: p.status,
          role: mem?.role || null,
        };
      });
    }
  }

  // Resolve emergency contact from employee_emergency_contacts first, then employees/skills
  let emergencyContact: {
    name: string | null;
    relationship: string | null;
    phone: string | null;
    address: string | null;
  } | null = null;

  if (emp?.id) {
    const { data: ec } = await supabase
      .from('employee_emergency_contacts')
      .select('name, relationship, phone, address')
      .eq('employee_id', emp.id)
      .eq('tenant_id', tenantId)
      .limit(1)
      .maybeSingle();

    const skillsObj = typeof emp.skills === 'object' && emp.skills && !Array.isArray(emp.skills) ? emp.skills : {};
    emergencyContact = {
      name: ec?.name ?? emp.emergency_contact_name ?? skillsObj.emergencyContactName ?? null,
      relationship: ec?.relationship ?? emp.emergency_contact_relationship ?? skillsObj.emergencyContactRelationship ?? null,
      phone: ec?.phone ?? emp.emergency_contact_phone ?? skillsObj.emergencyContactPhone ?? null,
      address: ec?.address ?? emp.emergency_contact_address ?? skillsObj.emergencyContactAddress ?? null,
    };
  }

  let currentPhone: string | null = emp?.phone || null;
  if (authUserId) {
    const { data: uRow } = await supabase
      .from('users')
      .select('phone')
      .eq('id', authUserId)
      .maybeSingle();
    if (uRow?.phone) currentPhone = uRow.phone;
  }

  return NextResponse.json({
    success: true,
    employeeRecordId: emp?.id || null,
    phone: currentPhone,
    emergencyContact,
    reportingManager,
    assignedProjects,
  });
}, { requireAuth: true });

export const PATCH = withApiHandler(async (request, context) => {
  const supabase = getAdminRouteSupabase();
  const tenantId = await resolveTenantId(context, supabase);
  if (!tenantId) throw new BadRequestError('Tenant info required');

  const body = await request.json();
  const parsed = selfProfileUpdateSchema.parse(body);

  const user = context.auth?.user;
  const { emp, authUserId } = await resolveSelfEmployee(supabase, tenantId, user, context.auth?.accessToken);
  if (!emp && !authUserId) {
    throw new NotFoundError('Employee profile not found');
  }

  if (parsed.phone !== undefined && authUserId) {
    const { error: userErr } = await supabase
      .from('users')
      .update({ phone: parsed.phone || null, updated_at: new Date().toISOString() })
      .eq('id', authUserId)
      .eq('tenant_id', tenantId);
    if (userErr) throw new BadRequestError(userErr.message);
  }

  if (emp?.id) {
    const existingCols = new Set(Object.keys(emp));
    const empUpdates: Record<string, any> = {};
    if (existingCols.has('updated_at')) empUpdates.updated_at = new Date().toISOString();
    if (parsed.phone !== undefined && existingCols.has('phone')) empUpdates.phone = parsed.phone || null;
    if (parsed.emergencyContactName !== undefined && existingCols.has('emergency_contact_name')) {
      empUpdates.emergency_contact_name = parsed.emergencyContactName || null;
    }
    if (parsed.emergencyContactRelationship !== undefined && existingCols.has('emergency_contact_relationship')) {
      empUpdates.emergency_contact_relationship = parsed.emergencyContactRelationship || null;
    }
    if (parsed.emergencyContactPhone !== undefined && existingCols.has('emergency_contact_phone')) {
      empUpdates.emergency_contact_phone = parsed.emergencyContactPhone || null;
    }
    if (parsed.emergencyContactAddress !== undefined && existingCols.has('emergency_contact_address')) {
      empUpdates.emergency_contact_address = parsed.emergencyContactAddress || null;
    }

    // Also persist in employees.skills JSONB metadata so getCurrentUser() reads it immediately
    if (existingCols.has('skills') && !Array.isArray(emp.skills)) {
      const currentSkills = typeof emp.skills === 'object' && emp.skills ? { ...emp.skills } : {};
      if (parsed.emergencyContactName !== undefined) currentSkills.emergencyContactName = parsed.emergencyContactName || null;
      if (parsed.emergencyContactRelationship !== undefined) {
        currentSkills.emergencyContactRelationship = parsed.emergencyContactRelationship || null;
      }
      if (parsed.emergencyContactPhone !== undefined) currentSkills.emergencyContactPhone = parsed.emergencyContactPhone || null;
      if (parsed.emergencyContactAddress !== undefined) currentSkills.emergencyContactAddress = parsed.emergencyContactAddress || null;
      empUpdates.skills = currentSkills;
    }

    if (Object.keys(empUpdates).length > 0) {
      const { error } = await supabase
        .from('employees')
        .update(empUpdates)
        .eq('id', emp.id)
        .eq('tenant_id', tenantId);

      if (error && error.code !== '42703' && error.code !== 'PGRST204') {
        throw new BadRequestError(error.message);
      }
    }

    // Sync emergency contact to employee_emergency_contacts table
    const hasEmergencyUpdate =
      parsed.emergencyContactName !== undefined ||
      parsed.emergencyContactRelationship !== undefined ||
      parsed.emergencyContactPhone !== undefined ||
      parsed.emergencyContactAddress !== undefined;

    if (hasEmergencyUpdate) {
      const { data: existingEc } = await supabase
        .from('employee_emergency_contacts')
        .select('id')
        .eq('employee_id', emp.id)
        .eq('tenant_id', tenantId)
        .limit(1)
        .maybeSingle();

      const ecPayload = {
        name: parsed.emergencyContactName || 'Emergency Contact',
        relationship: parsed.emergencyContactRelationship || 'Family',
        phone: parsed.emergencyContactPhone || null,
        address: parsed.emergencyContactAddress || null,
      };

      if (existingEc?.id) {
        await supabase
          .from('employee_emergency_contacts')
          .update(ecPayload)
          .eq('id', existingEc.id)
          .eq('tenant_id', tenantId);
      } else if (parsed.emergencyContactName || parsed.emergencyContactPhone) {
        await supabase.from('employee_emergency_contacts').insert({
          tenant_id: tenantId,
          employee_id: emp.id,
          ...ecPayload,
        });
      }
    }
  }

  return NextResponse.json({
    success: true,
    message: 'Personal contact and emergency details updated.',
  });
}, { requireAuth: true });

