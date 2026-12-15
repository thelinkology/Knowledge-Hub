import 'server-only'
import dayjs from 'dayjs'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, unwrap } from '@/server/data/supabase/errors'
import { taskCode } from '@/utils/taskBoard'
import { issueCode } from '@/utils/issues'
import { addDays } from '@/utils/calendar'
import { COMING_UP_DAYS, RESOLVED_WINDOW_DAYS, comingUp, sortMyWork, type AgendaDue } from '@/utils/home'
import { taskStatusLabel, type TaskStatus } from '@/@types/tasks/ClientTask'
import { OPEN_ISSUE_STATUSES, issueStatusTeamLabel, type IssueStatus } from '@/@types/issues/ClientIssue'
import type { EventKind, EventRepeat } from '@/@types/calendar/ClientEvent'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { HomeAgendaItem, HomeIssueCounts, HomeMyWork, HomeWorkItem } from '@/@types/reports/Overview'

/*
 * Home's delivery sections: the work list ("Me": assigned to the person; "Company": every client's) and "Coming
 * up" for the team (callers check `clients.read`), and the issue tiles for client accounts (scoped to
 * SessionUser.clientIds).
 */

/** Rows the work list shows (the totals count them all) */
const WORK_SHOWN = 8
/** Most open tasks (and issues) read to pick the first few; the totals are counted, not read */
const WORK_READ = 500

interface WorkRow {
    id: string
    number: number
    /** A subtask's main task's number (tasks only) */
    parent_number?: number | null
    title: string
    due_on: string | null
    client_id: string
    client: { name: string } | null
    assignees?: { profile: { display_name: string | null } | null }[]
}

const WORK_COLUMNS = 'id, number, title, status, due_on, client_id, client:clients(name)'
const TASK_COLUMNS = `${WORK_COLUMNS}, parent_number`
const MINE = (columns: string, table: string) => `${columns}, ${table}!inner(user_id)`
const WITH_ASSIGNEES = (columns: string, table: string) =>
    `${columns}, assignees:${table}(profile:profiles(display_name))`

/**
 * Tasks (not done) and issues (not resolved or closed), earliest due first: assigned to `userId`, or, with null,
 * across every client (with who each is assigned to)
 */
export async function getWork(today: string, userId: string | null): Promise<HomeMyWork> {
    const db = supabaseAdmin()
    const tasks = () => {
        const q = db
            .from('client_tasks')
            .select(
                userId
                    ? MINE(TASK_COLUMNS, 'client_task_assignees')
                    : WITH_ASSIGNEES(TASK_COLUMNS, 'client_task_assignees'),
                {
                    count: 'exact',
                },
            )
            .neq('status', 'done')
        return userId ? q.eq('client_task_assignees.user_id', userId) : q
    }
    const issues = () => {
        const q = db
            .from('client_issues')
            .select(
                userId
                    ? MINE(WORK_COLUMNS, 'client_issue_assignees')
                    : WITH_ASSIGNEES(WORK_COLUMNS, 'client_issue_assignees'),
                {
                    count: 'exact',
                },
            )
            .in('status', [...OPEN_ISSUE_STATUSES])
        return userId ? q.eq('client_issue_assignees.user_id', userId) : q
    }
    const earliestDue = { ascending: true, nullsFirst: false } as const
    const [taskRows, issueRows, lateTasks, lateIssues] = await Promise.all([
        tasks().order('due_on', earliestDue).limit(WORK_READ),
        issues().order('due_on', earliestDue).limit(WORK_READ),
        tasks().lt('due_on', today).limit(1),
        issues().lt('due_on', today).limit(1),
    ])
    const item = (kind: HomeWorkItem['kind'], row: WorkRow, statusLabel: string): HomeWorkItem => ({
        kind,
        id: row.id,
        code: kind === 'task' ? taskCode(row.number, row.parent_number) : issueCode(row.number),
        title: row.title,
        clientId: row.client_id,
        clientName: row.client?.name ?? '',
        statusLabel,
        dueOn: row.due_on,
        ...(userId ? {} : { assignees: (row.assignees ?? []).map((a) => a.profile?.display_name ?? 'Someone').sort() }),
    })
    const what = userId ? 'your' : "the company's"
    const taskItems = unwrap(taskRows, `load ${what} tasks`).map((row) => {
        const task = row as unknown as WorkRow & { status: TaskStatus }
        return item('task', task, taskStatusLabel[task.status])
    })
    const issueItems = unwrap(issueRows, `load ${what} issues`).map((row) => {
        const issue = row as unknown as WorkRow & { status: IssueStatus }
        return item('issue', issue, issueStatusTeamLabel[issue.status])
    })
    check(lateTasks, 'count the overdue tasks')
    check(lateIssues, 'count the overdue issues')
    return {
        items: sortMyWork([...taskItems, ...issueItems]).slice(0, WORK_SHOWN),
        openTasks: taskRows.count ?? taskItems.length,
        openIssues: issueRows.count ?? issueItems.length,
        overdue: (lateTasks.count ?? 0) + (lateIssues.count ?? 0),
    }
}

interface EventRow {
    id: string
    title: string
    kind: EventKind
    starts_on: string
    ends_on: string
    start_time: string | null
    end_time: string | null
    repeat: EventRepeat
    repeat_until: string | null
    client_id: string
    client: { name: string } | null
}

/** Every client's events and open due dates in the next COMING_UP_DAYS days */
export async function getComingUp(today: string): Promise<HomeAgendaItem[]> {
    const end = addDays(today, COMING_UP_DAYS - 1)
    const db = supabaseAdmin()
    const [events, tasks, issues] = await Promise.all([
        db
            .from('client_events')
            .select(
                'id, title, kind, starts_on, ends_on, start_time, end_time, repeat, repeat_until, client_id, client:clients(name)',
            )
            .lte('starts_on', end)
            // A one-off event that's over can't come up; a repeating one may, until its last repeat
            .or(`ends_on.gte.${today},repeat_until.gte.${today}`)
            .limit(1000),
        db
            .from('client_tasks')
            .select('id, number, parent_number, title, due_on, client_id, client:clients(name)')
            .gte('due_on', today)
            .lte('due_on', end)
            .neq('status', 'done')
            .limit(200),
        db
            .from('client_issues')
            .select('id, number, title, due_on, client_id, client:clients(name)')
            .gte('due_on', today)
            .lte('due_on', end)
            .in('status', [...OPEN_ISSUE_STATUSES])
            .limit(200),
    ])
    const dueOf = (kind: AgendaDue['kind'], row: WorkRow): AgendaDue => ({
        kind,
        id: row.id,
        code: kind === 'task' ? taskCode(row.number, row.parent_number) : issueCode(row.number),
        title: row.title,
        clientId: row.client_id,
        clientName: row.client?.name ?? '',
        dueOn: row.due_on as string,
    })
    return comingUp(
        unwrap(events, 'load the calendar').map((row) => {
            const e = row as unknown as EventRow
            return {
                id: e.id,
                title: e.title,
                kind: e.kind,
                clientId: e.client_id,
                clientName: e.client?.name ?? '',
                startsOn: e.starts_on,
                endsOn: e.ends_on,
                startTime: e.start_time ? e.start_time.slice(0, 5) : null,
                endTime: e.end_time ? e.end_time.slice(0, 5) : null,
                repeat: e.repeat,
                repeatUntil: e.repeat_until,
            }
        }),
        [
            ...unwrap(tasks, 'load the task due dates').map((row) => dueOf('task', row as unknown as WorkRow)),
            ...unwrap(issues, 'load the issue due dates').map((row) => dueOf('issue', row as unknown as WorkRow)),
        ],
        today,
    )
}

/** A client account's issues by status, within their clients (none assigned: all zero) */
export async function getIssueCounts(user: SessionUser): Promise<HomeIssueCounts> {
    const clientIds = user.clientIds ?? []
    if (user.clientIds !== null && !clientIds.length) return { open: 0, waiting: 0, inProgress: 0, resolvedRecently: 0 }
    const since = dayjs().subtract(RESOLVED_WINDOW_DAYS, 'day').toISOString()
    const count = async (narrow: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
        const result = await narrow(base())
        check(result, 'count your issues')
        return result.count ?? 0
    }
    const base = () => {
        const query = supabaseAdmin().from('client_issues').select('id', { count: 'exact', head: true })
        return user.clientIds === null ? query : query.in('client_id', clientIds)
    }
    const [open, waiting, inProgress, resolvedRecently] = await Promise.all([
        count((q) => q.in('status', [...OPEN_ISSUE_STATUSES])),
        count((q) => q.eq('status', 'waiting_on_client')),
        count((q) => q.eq('status', 'in_progress')),
        count((q) => q.in('status', ['resolved', 'closed']).gte('resolved_at', since)),
    ])
    return { open, waiting, inProgress, resolvedRecently }
}
