import { NextResponse } from 'next/server';
import { withApiHandler } from '@/server/http/handler';
import { BadRequestError, NotFoundError, ForbiddenError } from '@/server/http/errors';
import { taskPrioritySchema, taskStatusSchema, createTaskSchema, updateTaskSchema } from '@/server/validation/tasks';
import {
  buildLegacyUserIdMap,
  getAdminRouteSupabase,
  getCurrentSupabaseActor,
  normalizeSupabaseTaskRecord,
  resolveAuthUserIdFromLegacyUserId,
} from '@/server/supabase/route-helpers';
import { hasFullAccess, UserRole } from '@/lib/permissions';


async function assertSupabaseTaskRelations(tenantId: string, accessToken: string, input: {
  projectId?: number;
  assignedTo?: number;
}) {
  const supabase = getAdminRouteSupabase();
  const actor = await getCurrentSupabaseActor(accessToken);

  if (input.projectId !== undefined) {
    const { data: project } = await supabase
      .from('projects')
      .select('id')
      .eq('id', input.projectId)
      .eq('tenant_id', tenantId)
      .single();
    if (!project) throw new NotFoundError('Project not found');

    // Security Guard: Check project membership for non-admins
    if (!hasFullAccess(actor.role as UserRole)) {
      const { data: membership } = await supabase
        .from('project_members')
        .select('id')
        .eq('project_id', input.projectId)
        .eq('user_id', actor.authUserId)
        .single();
      
      if (!membership) throw new ForbiddenError('You are not a member of this project');
    }
  }

  if (input.assignedTo !== undefined) {
    await resolveAuthUserIdFromLegacyUserId(accessToken, input.assignedTo, tenantId);
  }
}

export const GET = withApiHandler(async (request, context) => {
  const searchParams = new URL(request.url).searchParams;
  const id = searchParams.get('id');

  const accessToken = context.auth?.accessToken;
  const tenantId = context.auth?.user.tenantId;
  if (!accessToken || !tenantId) throw new BadRequestError('Authorization and tenant info required');
  
  const supabase = getAdminRouteSupabase();

  if (id) {
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', Number(id))
      .eq('tenant_id', tenantId)
      .single();
    if (error || !data) throw new NotFoundError('Task not found');
    const userMap = await buildLegacyUserIdMap(accessToken, [String(data.assigned_to)], tenantId);
    return NextResponse.json(normalizeSupabaseTaskRecord(data, userMap));
  }

  const limit = Math.min(Number(searchParams.get('limit') ?? '10'), 500);
  const offset = Math.max(Number(searchParams.get('offset') ?? '0'), 0);
  const sort = searchParams.get('sort') ?? 'id';
  const search = searchParams.get('search');
  const projectId = searchParams.get('projectId');
  const milestoneId = searchParams.get('milestoneId');
  const sprintId = searchParams.get('sprintId');
  const assignedTo = searchParams.get('assignedTo');
  const status = searchParams.get('status');
  const priority = searchParams.get('priority');
  
  let query = supabase
    .from('tasks')
    .select('*', { count: 'exact' })
    .eq('tenant_id', tenantId);

  if (search) query = query.or(`title.ilike.%${search}%,description.ilike.%${search}%`);
  if (projectId) query = query.eq('project_id', Number(projectId));
  if (milestoneId) query = query.eq('milestone_id', Number(milestoneId));
  if (sprintId === 'none' || sprintId === 'backlog') {
    query = query.is('sprint_id', null);
  } else if (sprintId) {
    query = query.eq('sprint_id', Number(sprintId));
  }
  if (assignedTo) query = query.eq('assigned_to', await resolveAuthUserIdFromLegacyUserId(accessToken, Number(assignedTo), tenantId));
  if (status) query = query.eq('status', taskStatusSchema.parse(status));
  if (priority) query = query.eq('priority', taskPrioritySchema.parse(priority));

  const { data, count, error } = await query
    .order(
      sort === 'dueDate'
        ? 'due_date'
        : sort === 'priority'
          ? 'priority'
          : sort === 'status'
            ? 'status'
            : 'id',
      { ascending: searchParams.get('order') === 'asc' }
    )
    .range(offset, offset + limit - 1);

  if (error) throw error;

  const userMap = await buildLegacyUserIdMap(
    accessToken,
    ((data as Record<string, unknown>[] | null) ?? []).map((row) => String(row.assigned_to)).filter(Boolean),
    tenantId
  );

  return NextResponse.json({
    success: true,
    data: ((data as Record<string, unknown>[] | null) ?? []).map((row) => normalizeSupabaseTaskRecord(row, userMap)),
    message: 'Tasks fetched successfully',
    errors: null,
    meta: {
      page: Math.floor(offset / limit) + 1,
      limit,
      total: Number(count ?? 0),
    },
  });
}, { requireAuth: true, roles: ['Employee'] });

export const POST = withApiHandler(async (request, context) => {
  const payload = createTaskSchema.parse(await request.json());

  const accessToken = context.auth?.accessToken;
  const tenantId = context.auth?.user.tenantId;
  if (!accessToken || !tenantId) throw new BadRequestError('Authorization and tenant info required');
  
  await assertSupabaseTaskRelations(tenantId, accessToken, payload);
  const supabase = getAdminRouteSupabase();
  const assignedToAuthUserId = await resolveAuthUserIdFromLegacyUserId(accessToken, payload.assignedTo, tenantId);

  const { data, error } = await supabase.from('tasks').insert({
    project_id: payload.projectId,
    title: payload.title.trim(),
    description: payload.description?.trim() || null,
    assigned_to: assignedToAuthUserId,
    due_date: payload.dueDate ?? null,
    status: payload.status ?? 'todo',
    priority: payload.priority ?? 'medium',
    tenant_id: tenantId,
    sprint_id: payload.sprintId ?? null,
    milestone_id: payload.milestoneId ?? null,
    story_points: payload.storyPoints ?? null,
    estimated_hours: payload.estimatedHours ?? 0.00,
    logged_hours: payload.loggedHours ?? 0.00,
    parent_id: payload.parentTaskId ?? null,
    task_type: payload.taskType ?? 'task',
    severity: payload.severity ?? 'medium',
    checklists: payload.checklists ?? [],
    epic_id: payload.epicId ?? null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).select('*').single();

  if (error || !data) throw error ?? new Error('Failed to create task');
  const userMap = await buildLegacyUserIdMap(accessToken, [assignedToAuthUserId], tenantId);
  return NextResponse.json(normalizeSupabaseTaskRecord(data, userMap), { status: 201 });
}, { requireAuth: true, roles: ['Employee'] });

export const PUT = withApiHandler(async (request, context) => {
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('Valid task id is required');

  const payload = updateTaskSchema.parse(await request.json());

  const accessToken = context.auth?.accessToken;
  const tenantId = context.auth?.user.tenantId;
  if (!accessToken || !tenantId) throw new BadRequestError('Authorization and tenant info required');
  
  const supabase = getAdminRouteSupabase();
  const { data: existingTask } = await supabase
    .from('tasks')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();
    
  if (!existingTask) throw new NotFoundError('Task not found');

  await assertSupabaseTaskRelations(tenantId, accessToken, {
    projectId: existingTask.project_id,
    assignedTo: payload.assignedTo,
  });

  // Enforce Jira dependency check: prevent advancing a blocked task before its blocker is Done
  const effectiveBlockedById =
    payload.blockedById !== undefined ? payload.blockedById : existingTask.blocked_by_id;
  if (
    payload.status &&
    ['in_progress', 'review', 'done'].includes(payload.status) &&
    effectiveBlockedById
  ) {
    const { data: blocker } = await supabase
      .from('tasks')
      .select('id, title, status')
      .eq('id', Number(effectiveBlockedById))
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (blocker && blocker.status !== 'done') {
      throw new BadRequestError(
        `Task is blocked by #${blocker.id} ("${blocker.title}") which is currently "${blocker.status}".`
      );
    }
  }

  const assignedToAuthUserId = payload.assignedTo !== undefined
    ? await resolveAuthUserIdFromLegacyUserId(accessToken, payload.assignedTo, tenantId)
    : undefined;

  const { data, error } = await supabase.from('tasks').update({
    ...(payload.title !== undefined ? { title: payload.title.trim() } : {}),
    ...(payload.description !== undefined ? { description: payload.description?.trim() || null } : {}),
    ...(assignedToAuthUserId !== undefined ? { assigned_to: assignedToAuthUserId } : {}),
    ...(payload.status !== undefined ? { status: payload.status } : {}),
    ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
    ...(payload.dueDate !== undefined ? { due_date: payload.dueDate ?? null } : {}),
    ...(payload.sprintId !== undefined ? { sprint_id: payload.sprintId } : {}),
    ...(payload.milestoneId !== undefined ? { milestone_id: payload.milestoneId } : {}),
    ...(payload.storyPoints !== undefined ? { story_points: payload.storyPoints } : {}),
    ...(payload.estimatedHours !== undefined ? { estimated_hours: payload.estimatedHours } : {}),
    ...(payload.loggedHours !== undefined ? { logged_hours: payload.loggedHours } : {}),
    ...(payload.parentTaskId !== undefined ? { parent_id: payload.parentTaskId } : {}),
    ...(payload.taskType !== undefined ? { task_type: payload.taskType } : {}),
    ...(payload.severity !== undefined ? { severity: payload.severity } : {}),
    ...(payload.checklists !== undefined ? { checklists: payload.checklists } : {}),
    ...(payload.epicId !== undefined ? { epic_id: payload.epicId } : {}),
    updated_at: new Date().toISOString(),
  })
  .eq('id', id)
  .eq('tenant_id', tenantId)
  .select('*')
  .single();

  if (error || !data) throw error ?? new Error('Failed to update task');
  const userMap = await buildLegacyUserIdMap(accessToken, [String(data.assigned_to)], tenantId);
  return NextResponse.json(normalizeSupabaseTaskRecord(data, userMap));
}, { requireAuth: true, roles: ['Employee'] });

export const DELETE = withApiHandler(async (request, context) => {
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('Valid task id is required');

  const accessToken = context.auth?.accessToken;
  const tenantId = context.auth?.user.tenantId;
  if (!accessToken || !tenantId) throw new BadRequestError('Authorization and tenant info required');
  
  const supabase = getAdminRouteSupabase();
  const { data: existingTask } = await supabase
    .from('tasks')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();
    
  if (!existingTask) throw new NotFoundError('Task not found');
  
  const { data, error } = await supabase
    .from('tasks')
    .update({
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      version: Number(existingTask.version ?? 1) + 1,
    })
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .select('*')
    .single();

  if (error || !data) throw new NotFoundError('Task not found');
  const userMap = await buildLegacyUserIdMap(accessToken, [String(data.assigned_to)], tenantId);
  return NextResponse.json({ message: 'Task deleted successfully', task: normalizeSupabaseTaskRecord(data, userMap) });
}, { requireAuth: true, roles: ['Manager'] });
