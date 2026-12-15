import 'server-only'
import dayjs from 'dayjs'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { unwrap } from '@/server/data/supabase/errors'
import { getPeople } from '@/server/actions/users'
import { taskCode } from '@/utils/taskBoard'
import { issueCode } from '@/utils/issues'
import { issueStage, taskStage } from '@/utils/workload'
import { taskStatusLabel, type TaskStatus } from '@/@types/tasks/ClientTask'
import { issueStatusTeamLabel, type IssueStatus } from '@/@types/issues/ClientIssue'
import type { TeamWorkload, WorkItem } from '@/@types/workload/Workload'

/*
 * Team workload (Workspace › Workload): every client's tasks and issues with their assignees, for the
 * delivery team (`clients.read`). Work still open is always included; done work only for the last
 * DONE_WINDOW_DAYS days, so "Done" says what was finished lately rather than ever.
 */

export const DONE_WINDOW_DAYS = 90

interface AssigneeRow {
    user_id: string
}

export async function getTeamWorkload(): Promise<TeamWorkload> {
    const since = dayjs().subtract(DONE_WINDOW_DAYS, 'day').toISOString()
    const db = supabaseAdmin()
    const [tasks, issues, people] = await Promise.all([
        db
            .from('client_tasks')
            .select(
                'id, number, parent_number, title, status, due_on, client_id, client:clients(name), assignees:client_task_assignees(user_id)',
            )
            .or(`status.neq.done,updated_at.gte.${since}`)
            .limit(5000),
        db
            .from('client_issues')
            .select(
                'id, number, title, status, due_on, client_id, client:clients(name), assignees:client_issue_assignees(user_id)',
            )
            .or(`resolved_at.is.null,resolved_at.gte.${since}`)
            .limit(5000),
        getPeople(),
    ])

    const items: WorkItem[] = [
        ...unwrap(tasks, 'load the tasks').map((row) => {
            const t = row as unknown as {
                id: string
                number: number
                parent_number: number | null
                title: string
                status: TaskStatus
                due_on: string | null
                client_id: string
                client: { name: string } | null
                assignees: AssigneeRow[]
            }
            return {
                kind: 'task' as const,
                id: t.id,
                code: taskCode(t.number, t.parent_number),
                title: t.title,
                clientId: t.client_id,
                clientName: t.client?.name ?? '',
                stage: taskStage(t.status),
                statusLabel: taskStatusLabel[t.status],
                dueOn: t.due_on,
                assigneeIds: t.assignees.map((a) => a.user_id),
            }
        }),
        ...unwrap(issues, 'load the issues').map((row) => {
            const i = row as unknown as {
                id: string
                number: number
                title: string
                status: IssueStatus
                due_on: string | null
                client_id: string
                client: { name: string } | null
                assignees: AssigneeRow[]
            }
            return {
                kind: 'issue' as const,
                id: i.id,
                code: issueCode(i.number),
                title: i.title,
                clientId: i.client_id,
                clientName: i.client?.name ?? '',
                stage: issueStage(i.status),
                statusLabel: issueStatusTeamLabel[i.status],
                dueOn: i.due_on,
                assigneeIds: i.assignees.map((a) => a.user_id),
            }
        }),
    ]
    return { items, people, today: dayjs().format('YYYY-MM-DD') }
}
