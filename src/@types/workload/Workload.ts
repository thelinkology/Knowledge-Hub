/*
 * Team workload (the Workspace › Workload page): every client's tasks and issues, by the person they're
 * assigned to. Tasks and issues share four stages so they can be counted together.
 */

export const WORK_STAGES = ['todo', 'in_progress', 'in_review', 'done'] as const
export type WorkStage = (typeof WORK_STAGES)[number]

export const workStageLabel: Record<WorkStage, string> = {
    todo: 'To do',
    in_progress: 'In progress',
    in_review: 'In review / waiting',
    done: 'Done',
}

/**
 * The stage's colour in the breakdown bar and its legend. "To do" is a quiet grey; the three others were checked
 * for colour-blind separation (in review / done is the closest pair, so the bar keeps gaps and a labelled legend).
 */
export const workStageBarClass: Record<WorkStage, string> = {
    todo: 'bg-gray-300 dark:bg-gray-600',
    in_progress: 'bg-primary',
    in_review: 'bg-warning',
    done: 'bg-success',
}

export interface WorkItem {
    kind: 'task' | 'issue'
    id: string
    /** T-012 / ISS-003 */
    code: string
    title: string
    clientId: string
    clientName: string
    stage: WorkStage
    /** The item's own status, as the team says it (In review, Waiting on client …) */
    statusLabel: string
    /** YYYY-MM-DD */
    dueOn: string | null
    assigneeIds: string[]
}

/** GET /api/workload */
export interface TeamWorkload {
    items: WorkItem[]
    /** Editors and administrators (the people work can be assigned to) */
    people: { id: string; name: string }[]
    /** The server's date (YYYY-MM-DD), for overdue */
    today: string
}
