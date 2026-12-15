import { z } from 'zod'

/*
 * The client task board (T-001, T-002 …): the delivery team's work for a client, in four columns. Cards are
 * dragged between columns (or moved with the card menu); editing a card changes its fields and assignees.
 * A main task may have subtasks (one level): tasks with a `parentId`, shown in its dialog and under it on the Gantt
 * chart, never in the columns. Time is logged on main tasks only.
 */

export const TASK_STATUSES = ['todo', 'in_progress', 'in_review', 'done'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const taskStatusLabel: Record<TaskStatus, string> = {
    todo: 'To do',
    in_progress: 'In progress',
    in_review: 'In review',
    done: 'Done',
}

export const TASK_KINDS = ['task', 'bug', 'change', 'question'] as const
export type TaskKind = (typeof TASK_KINDS)[number]

export const taskKindLabel: Record<TaskKind, string> = {
    task: 'Task',
    bug: 'Bug',
    change: 'Change',
    question: 'Question',
}

export const taskKindTagClass: Record<TaskKind, string> = {
    task: 'bg-info-subtle text-info border-transparent',
    bug: 'bg-warning-subtle text-warning border-transparent',
    change: 'bg-primary-subtle text-primary border-transparent',
    question: 'bg-gold-subtle text-gold border-transparent',
}

export const TASK_PRIORITIES = ['low', 'normal', 'high'] as const
export type TaskPriority = (typeof TASK_PRIORITIES)[number]

export const taskPriorityLabel: Record<TaskPriority, string> = {
    low: 'Low priority',
    normal: 'Normal',
    high: 'High priority',
}

/** Normal priority shows no tag */
export const taskPriorityTagClass: Record<Exclude<TaskPriority, 'normal'>, string> = {
    low: 'bg-gray-100 text-gray-600 border-transparent dark:bg-gray-700 dark:text-gray-300',
    high: 'bg-error-subtle text-error border-transparent',
}

export interface TaskAssignee {
    id: string
    name: string
}

export interface ClientTask {
    id: string
    number: number
    /** T-001; a subtask's is under its main task's: T-001.1 */
    code: string
    /** The main task this is a subtask of; null = a main task */
    parentId: string | null
    title: string
    /** Markdown */
    details: string
    status: TaskStatus
    kind: TaskKind
    priority: TaskPriority
    /** YYYY-MM-DD: when work starts (the Gantt bar's left end) */
    startsOn: string | null
    /** YYYY-MM-DD */
    dueOn: string | null
    buildId: string | null
    buildTag: string | null
    /** Order within its column (0 = top), or among its main task's subtasks */
    position: number
    assignees: TaskAssignee[]
    commentCount: number
    updatedAt: Date
    updatedByName: string | null
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

const optionalDate = z
    .string()
    .trim()
    .nullable()
    .transform((value) => value || null)
    .refine((value) => value === null || (DATE.test(value) && !Number.isNaN(Date.parse(value))), 'Pick a date')

/** POST /api/clients/[clientId]/tasks, PUT …/tasks/[taskId] */
export const SaveTaskSchema = z
    .object({
        title: z.string().trim().min(2, 'Say what needs doing').max(200),
        details: z.string().max(20000).default(''),
        status: z.enum(TASK_STATUSES),
        kind: z.enum(TASK_KINDS),
        priority: z.enum(TASK_PRIORITIES),
        startsOn: optionalDate.default(null),
        dueOn: optionalDate,
        buildId: z.string().uuid().nullable(),
        assigneeIds: z.array(z.string().uuid()).max(10, 'Assign 10 people at most').default([]),
        /** A new task only: the main task to add it under. A saved task keeps its parent whatever this says */
        parentId: z.string().uuid().nullable().default(null),
    })
    .refine((input) => !input.startsOn || !input.dueOn || input.startsOn <= input.dueOn, {
        message: 'Start on or before the due date',
        path: ['startsOn'],
    })
export type SaveTaskInput = z.infer<typeof SaveTaskSchema>

/** POST /api/clients/[clientId]/tasks/[taskId]/move */
export const MoveTaskSchema = z.object({
    status: z.enum(TASK_STATUSES),
    /** 0 = top of the column; past the end = bottom */
    index: z.number().int().min(0).max(10000),
})
export type MoveTaskInput = z.infer<typeof MoveTaskSchema>

export interface TaskComment {
    id: string
    authorId: string | null
    authorName: string | null
    /** Plain text (shown with line breaks, never as HTML) */
    body: string
    createdAt: Date
}

/** POST /api/clients/[clientId]/tasks/[taskId]/comments */
export const AddTaskCommentSchema = z.object({
    body: z.string().trim().min(1, 'Write a comment first').max(5000, 'Keep a comment under 5,000 characters'),
})
export type AddTaskCommentInput = z.infer<typeof AddTaskCommentSchema>
