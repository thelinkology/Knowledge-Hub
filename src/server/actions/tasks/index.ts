import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { recordAudit } from '@/server/actions/audit'
import { recordActivity, recordActivityAfterResponse, type ActivityInput } from '@/server/actions/activity'
import { findClient } from '@/server/actions/clients'
import { getPeople } from '@/server/actions/users'
import { ConflictError, DataError, ForbiddenError, NotFoundError } from '@/@types/errors'
import { taskCode } from '@/utils/taskBoard'
import { commentExcerpt } from '@/utils/activity'
import { findMentions } from '@/utils/mentions'
import { allInOrder } from '@/utils/promises'
import { isAdminRole, TEAM_ROLES } from '@/@types/auth/Roles'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type {
    AddTaskCommentInput,
    ClientTask,
    MoveTaskInput,
    SaveTaskInput,
    TaskComment,
    TaskKind,
    TaskPriority,
    TaskStatus,
} from '@/@types/tasks/ClientTask'

/*
 * The client task board. Numbers, positions and assignees change in SQL (save_client_task, move_client_task),
 * one writer per client at a time. Comments are added by anyone who may edit the client and removed by their
 * author or an administrator. Callers have checked `clients.read` (reads) or `clients.manage` (writes).
 *
 * Independent checks and reads run together (allInOrder keeps the error the sequence would have given). The
 * task board doesn't read the activity log back, so saves write it after the response (recordActivityAfterResponse);
 * deletions write the audit line and the activity before it.
 */

const SELECT =
    'id, number, parent_id, parent_number, title, details, status, kind, priority, starts_on, due_on, build_id, position, updated_at, build:client_builds(tag), updater:profiles!client_tasks_updated_by_fkey(display_name), assignees:client_task_assignees(user_id, profile:profiles(display_name)), comments:client_task_comments(count)'

interface TaskRow {
    id: string
    number: number
    parent_id: string | null
    parent_number: number | null
    title: string
    details: string
    status: TaskStatus
    kind: TaskKind
    priority: TaskPriority
    starts_on: string | null
    due_on: string | null
    build_id: string | null
    position: number
    updated_at: string
    build: { tag: string } | null
    updater: { display_name: string } | null
    assignees: { user_id: string; profile: { display_name: string } | null }[]
    comments: { count: number }[]
}

const mapTask = (row: TaskRow): ClientTask => ({
    id: row.id,
    number: row.number,
    code: taskCode(row.number, row.parent_number),
    parentId: row.parent_id,
    title: row.title,
    details: row.details,
    status: row.status,
    kind: row.kind,
    priority: row.priority,
    startsOn: row.starts_on,
    dueOn: row.due_on,
    buildId: row.build_id,
    buildTag: row.build?.tag ?? null,
    position: row.position,
    assignees: row.assignees
        .map((a) => ({ id: a.user_id, name: a.profile?.display_name ?? 'Unknown' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    commentCount: row.comments[0]?.count ?? 0,
    updatedAt: new Date(row.updated_at),
    updatedByName: row.updater?.display_name ?? null,
})

async function assertClient(clientId: string) {
    if (!(await findClient(clientId))) throw new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
}

const taskNotFound = () => new NotFoundError('That task doesn’t exist any more. Reload the board.', 'TASK_NOT_FOUND')

/** That the task is the client's, from its own row alone (for its comments) */
async function assertTask(clientId: string, taskId: string) {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_tasks')
            .select('id')
            .eq('id', taskId)
            .eq('client_id', clientId)
            .maybeSingle(),
        'load the task',
    )
    if (!row) throw taskNotFound()
}

async function loadTask(clientId: string, taskId: string): Promise<ClientTask> {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_tasks')
            .select(SELECT)
            .eq('id', taskId)
            .eq('client_id', clientId)
            .maybeSingle(),
        'load the task',
    )
    if (!row) throw taskNotFound()
    return mapTask(row as unknown as TaskRow)
}

/** The build must be this client's, and assignees people who work on clients (editors and administrators) */
async function assertReferences(clientId: string, input: SaveTaskInput) {
    const wanted = [...new Set(input.assigneeIds)]
    await allInOrder([assertBuild(clientId, input.buildId), assertAssignees(wanted)])
    return wanted
}

async function assertBuild(clientId: string, buildId: string | null) {
    if (!buildId) return
    const build = unwrapMaybe(
        await supabaseAdmin()
            .from('client_builds')
            .select('id')
            .eq('id', buildId)
            .eq('client_id', clientId)
            .maybeSingle(),
        'find the build',
    )
    if (!build) throw new DataError('That build doesn’t exist for this client.', 'BUILD_NOT_FOUND')
}

async function assertAssignees(wanted: string[]) {
    if (!wanted.length) return
    const found = unwrap(
        await supabaseAdmin()
            .from('profiles')
            .select('id')
            .in('id', wanted)
            .in('role', [...TEAM_ROLES]),
        'find the people',
    )
    if (found.length !== wanted.length) {
        throw new DataError('Assign tasks to editors or administrators only.', 'INVALID_ASSIGNEE')
    }
}

/** Every task on the client's board (the browser groups them into columns) */
export async function getClientTasks(clientId: string): Promise<ClientTask[]> {
    await assertClient(clientId)
    return listTasks(clientId)
}

async function listTasks(clientId: string): Promise<ClientTask[]> {
    return unwrap(
        await supabaseAdmin()
            .from('client_tasks')
            .select(SELECT)
            .eq('client_id', clientId)
            .order('status')
            .order('position')
            .limit(2000),
        'load the task board',
    ).map((row) => mapTask(row as unknown as TaskRow))
}

/** Adds a task (taskId null: the next number, at the bottom of its column or of its main task) or saves a change */
export async function saveClientTask(
    user: SessionUser,
    clientId: string,
    taskId: string | null,
    input: SaveTaskInput,
): Promise<ClientTask> {
    // The client, the build and assignees, and the task as it was: read together, errors in that order
    const [, assigneeIds, before] = await allInOrder([
        assertClient(clientId),
        assertReferences(clientId, input),
        taskId ? loadTask(clientId, taskId) : null,
    ])
    const { data, error } = await supabaseAdmin().rpc('save_client_task', {
        p_client_id: clientId,
        p_task_id: taskId as string,
        p_fields: {
            title: input.title,
            details: input.details,
            status: input.status,
            kind: input.kind,
            priority: input.priority,
            startsOn: input.startsOn,
            dueOn: input.dueOn,
            buildId: input.buildId,
            parentId: input.parentId,
        },
        p_assignee_ids: assigneeIds,
        p_saved_by: user.id,
    })
    if (error) throw toAppError(error, 'save the task')
    const after = await loadTask(clientId, data as string)
    recordActivityAfterResponse(user, taskChanges(clientId, before, after))
    return after
}

/** The activity log: what a save changed (a new task, a new column, new assignees, or other edits) */
function taskChanges(clientId: string, before: ClientTask | null, after: ClientTask): ActivityInput[] {
    const base = { clientId, area: 'task' as const, subjectId: after.id, subjectLabel: after.code }
    const entries: ActivityInput[] = []
    if (!before) {
        entries.push({ ...base, action: 'created', details: { title: after.title } })
    } else {
        if (before.status !== after.status) {
            entries.push({
                ...base,
                action: 'status_changed',
                details: { from: before.status, to: after.status, title: after.title },
            })
        }
        const edited =
            before.title !== after.title ||
            before.details !== after.details ||
            before.kind !== after.kind ||
            before.priority !== after.priority ||
            before.startsOn !== after.startsOn ||
            before.dueOn !== after.dueOn ||
            before.buildId !== after.buildId
        if (edited) entries.push({ ...base, action: 'changed', details: { title: after.title } })
    }
    const added = after.assignees.filter((a) => !before?.assignees.some((b) => b.id === a.id))
    if (added.length) {
        entries.push({
            ...base,
            action: 'assigned',
            details: { names: added.map((a) => a.name), title: after.title },
            mentions: added.map((a) => a.id),
        })
    }
    return entries
}

/** Moves a task to a column and place; returns the whole board as it now stands */
export async function moveClientTask(
    user: SessionUser,
    clientId: string,
    taskId: string,
    input: MoveTaskInput,
): Promise<ClientTask[]> {
    const before = await loadTask(clientId, taskId)
    const { error } = await supabaseAdmin().rpc('move_client_task', {
        p_client_id: clientId,
        p_task_id: taskId,
        p_status: input.status,
        p_index: input.index,
        p_moved_by: user.id,
    })
    if (error) throw toAppError(error, 'move the task')
    if (before.status !== input.status) {
        recordActivityAfterResponse(user, {
            clientId,
            area: 'task',
            action: 'status_changed',
            subjectId: before.id,
            subjectLabel: before.code,
            details: { from: before.status, to: input.status, title: before.title },
        })
    }
    // The task was found on this client's board, so the client exists
    return listTasks(clientId)
}

/** Logged hours belong to the client's bucket and reports, so a task that has any (or a timer running) stays */
async function assertNoTime(taskId: string) {
    const db = supabaseAdmin()
    const [entries, timers] = await Promise.all([
        db.from('time_entries').select('id', { count: 'exact', head: true }).eq('task_id', taskId),
        db.from('time_timers').select('user_id', { count: 'exact', head: true }).eq('task_id', taskId),
    ])
    check(entries, 'check the task’s hours')
    check(timers, 'check the task’s hours')
    if (entries.count || timers.count) {
        throw new ConflictError(
            entries.count
                ? 'This task has hours logged on it, so it can’t be deleted. Move it to Done instead.'
                : 'Someone’s timer is running on this task. Delete it once the timer is stopped or discarded.',
            'TASK_HAS_TIME',
        )
    }
}

/** Deletes a task with its comments and subtasks for good (audited); refused once hours are logged on it */
export async function deleteClientTask(user: SessionUser, clientId: string, taskId: string) {
    const [task] = await allInOrder([loadTask(clientId, taskId), assertNoTime(taskId)])
    check(await supabaseAdmin().from('client_tasks').delete().eq('id', taskId), 'delete the task')
    // Neither throws: together, and the audit line is written before the response
    await Promise.all([
        recordAudit(user, 'client_task.deleted', 'client', clientId, { task: task.code, title: task.title }),
        recordActivity(user, {
            clientId,
            area: 'task',
            action: 'deleted',
            subjectId: task.id,
            subjectLabel: task.code,
            details: { title: task.title },
        }),
    ])
}

// ── Comments ──────────────────────────────────────────────────────────────────────────────────────

interface CommentRow {
    id: string
    author_id: string | null
    body: string
    created_at: string
    author: { display_name: string } | null
}

const mapComment = (row: CommentRow): TaskComment => ({
    id: row.id,
    authorId: row.author_id,
    authorName: row.author?.display_name ?? null,
    body: row.body,
    createdAt: new Date(row.created_at),
})

const COMMENT_SELECT = 'id, author_id, body, created_at, author:profiles(display_name)'

/** The task's comments, oldest first */
export async function getTaskComments(clientId: string, taskId: string): Promise<TaskComment[]> {
    const [, rows] = await allInOrder([
        assertTask(clientId, taskId),
        supabaseAdmin()
            .from('client_task_comments')
            .select(COMMENT_SELECT)
            .eq('task_id', taskId)
            .order('created_at')
            .limit(500),
    ])
    return unwrap(rows, 'load the comments').map((row) => mapComment(row as unknown as CommentRow))
}

export async function addTaskComment(
    user: SessionUser,
    clientId: string,
    taskId: string,
    input: AddTaskCommentInput,
): Promise<TaskComment> {
    const task = await loadTask(clientId, taskId)
    const row = unwrap(
        await supabaseAdmin()
            .from('client_task_comments')
            .insert({ task_id: taskId, author_id: user.id, body: input.body })
            .select(COMMENT_SELECT)
            .single(),
        'add the comment',
    )
    // Who was mentioned only matters to the log: looked up after the response too
    recordActivityAfterResponse(user, async () => ({
        clientId,
        area: 'task',
        action: 'commented',
        subjectId: task.id,
        subjectLabel: task.code,
        details: { excerpt: commentExcerpt(input.body), title: task.title },
        mentions: findMentions(input.body, await getPeople()).filter((id) => id !== user.id),
    }))
    return mapComment(row as unknown as CommentRow)
}

/** A comment is removed by its author, or by an administrator */
export async function deleteTaskComment(user: SessionUser, clientId: string, taskId: string, commentId: string) {
    const [, found] = await allInOrder([
        assertTask(clientId, taskId),
        supabaseAdmin()
            .from('client_task_comments')
            .select('id, author_id')
            .eq('id', commentId)
            .eq('task_id', taskId)
            .maybeSingle(),
    ])
    const comment = unwrapMaybe(found, 'find the comment')
    if (!comment) throw new NotFoundError('That comment doesn’t exist any more.', 'COMMENT_NOT_FOUND')
    if (comment.author_id !== user.id && !isAdminRole(user.role)) {
        throw new ForbiddenError('Only the person who wrote a comment can remove it.', 'NOT_COMMENT_AUTHOR')
    }
    check(await supabaseAdmin().from('client_task_comments').delete().eq('id', commentId), 'remove the comment')
}
