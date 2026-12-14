import { z } from 'zod'

/*
 * The client issue log (ISS-001, ISS-002 …): problems a client reports, shared with the client. Viewers
 * assigned to the client report issues, comment and attach files; the team (clients.manage) also sets the
 * status, priority, assignees and due date. The reporter may correct their own issue's title, description,
 * labels and priority.
 */

export const ISSUE_STATUSES = ['open', 'in_progress', 'waiting_on_client', 'resolved', 'closed'] as const
export type IssueStatus = (typeof ISSUE_STATUSES)[number]

export const issueStatusLabel: Record<IssueStatus, string> = {
    open: 'Open',
    in_progress: 'In progress',
    waiting_on_client: 'Waiting on you',
    resolved: 'Resolved',
    closed: 'Closed',
}

/** What the team sees for "waiting_on_client" (the client sees "Waiting on you") */
export const issueStatusTeamLabel: Record<IssueStatus, string> = {
    ...issueStatusLabel,
    waiting_on_client: 'Waiting on client',
}

export const issueStatusTagClass: Record<IssueStatus, string> = {
    open: 'bg-info-subtle text-info border-transparent',
    in_progress: 'bg-primary-subtle text-primary border-transparent',
    waiting_on_client: 'bg-gold-subtle text-gold border-transparent',
    resolved: 'bg-success-subtle text-success border-transparent',
    closed: 'bg-gray-100 text-gray-600 border-transparent dark:bg-gray-700 dark:text-gray-300',
}

/** The dot before a status in the activity log */
export const issueStatusDotClass: Record<IssueStatus, string> = {
    open: 'bg-info',
    in_progress: 'bg-primary',
    waiting_on_client: 'bg-gold',
    resolved: 'bg-success',
    closed: 'bg-gray-400',
}

/** Resolved and closed issues are done; the rest are still being worked on */
export const OPEN_ISSUE_STATUSES: readonly IssueStatus[] = ['open', 'in_progress', 'waiting_on_client']

export const ISSUE_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const
export type IssuePriority = (typeof ISSUE_PRIORITIES)[number]

export const issuePriorityLabel: Record<IssuePriority, string> = {
    low: 'Low',
    normal: 'Normal',
    high: 'High',
    urgent: 'Urgent',
}

export const issuePriorityTextClass: Record<IssuePriority, string> = {
    low: 'text-gray-500 dark:text-gray-400',
    normal: 'text-info',
    high: 'text-warning',
    urgent: 'text-error',
}

export const ISSUE_LABELS = [
    'bug',
    'live_issue',
    'data',
    'performance',
    'access',
    'change_request',
    'question',
] as const
export type IssueLabel = (typeof ISSUE_LABELS)[number]

export const issueLabelText: Record<IssueLabel, string> = {
    bug: 'Bug',
    live_issue: 'Live issue',
    data: 'Data',
    performance: 'Performance',
    access: 'Access',
    change_request: 'Change request',
    question: 'Question',
}

export const issueLabelTagClass: Record<IssueLabel, string> = {
    bug: 'bg-gold-subtle text-gold border-transparent',
    live_issue: 'bg-error-subtle text-error border-transparent',
    data: 'bg-info-subtle text-info border-transparent',
    performance: 'bg-warning-subtle text-warning border-transparent',
    access: 'bg-primary-subtle text-primary border-transparent',
    change_request: 'bg-success-subtle text-success border-transparent',
    question: 'bg-gray-100 text-gray-700 border-transparent dark:bg-gray-700 dark:text-gray-200',
}

/** The dot before a label in the activity log */
export const issueLabelDotClass: Record<IssueLabel, string> = {
    bug: 'bg-gold',
    live_issue: 'bg-error',
    data: 'bg-info',
    performance: 'bg-warning',
    access: 'bg-primary',
    change_request: 'bg-success',
    question: 'bg-gray-400',
}

export interface IssuePerson {
    id: string
    name: string
}

export interface ClientIssue {
    id: string
    clientId: string
    clientName: string
    number: number
    /** ISS-001 */
    code: string
    title: string
    /** Markdown */
    description: string
    status: IssueStatus
    priority: IssuePriority
    labels: IssueLabel[]
    /** YYYY-MM-DD */
    dueOn: string | null
    reporter: IssuePerson | null
    assignees: IssuePerson[]
    commentCount: number
    attachmentCount: number
    resolvedAt: Date | null
    createdAt: Date
    updatedAt: Date
}

/** GET /api/issues */
/** The issue list's views: every open issue, two open statuses on their own, the finished ones, or all */
export const ISSUE_VIEWS = ['open', 'waiting', 'in_progress', 'resolved', 'all'] as const
export type IssueView = (typeof ISSUE_VIEWS)[number]

export const IssuesQuerySchema = z.object({
    clientId: z.string().uuid().optional(),
    view: z.enum(ISSUE_VIEWS).default('open'),
    q: z.string().trim().max(100).optional(),
})
export type IssuesQuery = z.infer<typeof IssuesQuerySchema>

const Title = z.string().trim().min(3, 'Say in a few words what’s wrong').max(200)
const Description = z.string().max(20000, 'Keep the description under 20,000 characters')
const Labels = z
    .array(z.enum(ISSUE_LABELS))
    .max(ISSUE_LABELS.length)
    .transform((labels) => [...new Set(labels)])
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** POST /api/issues — anyone who may read the client's issues reports one */
export const ReportIssueSchema = z.object({
    clientId: z.string().uuid('Pick the client'),
    title: Title,
    description: Description.default(''),
    labels: Labels.default([]),
    priority: z.enum(ISSUE_PRIORITIES).default('normal'),
})
export type ReportIssueInput = z.infer<typeof ReportIssueSchema>

/**
 * PUT /api/issues/[issueId] — a field left out keeps its value. The reporter may change title,
 * description, labels and priority; status, due date and assignees need clients.manage (checked on the server).
 */
export const UpdateIssueSchema = z.object({
    title: Title.optional(),
    description: Description.optional(),
    labels: Labels.optional(),
    priority: z.enum(ISSUE_PRIORITIES).optional(),
    status: z.enum(ISSUE_STATUSES).optional(),
    dueOn: z
        .string()
        .trim()
        .nullable()
        .transform((value) => value || null)
        .refine((value) => value === null || (DATE.test(value) && !Number.isNaN(Date.parse(value))), 'Pick a date')
        .optional(),
    assigneeIds: z.array(z.string().uuid()).max(10, 'Assign 10 people at most').optional(),
})
export type UpdateIssueInput = z.infer<typeof UpdateIssueSchema>

/** The fields only the team (clients.manage) may change */
export const TEAM_ONLY_ISSUE_FIELDS = [
    'status',
    'dueOn',
    'assigneeIds',
] as const satisfies readonly (keyof UpdateIssueInput)[]

export interface IssueComment {
    id: string
    authorId: string | null
    authorName: string | null
    /** Plain text (shown with line breaks and @mentions, never as HTML); empty when the comment is only files */
    body: string
    createdAt: Date
    /** Screenshots and files sent with the comment */
    attachments: IssueAttachment[]
}

/** The most files one comment carries */
export const MAX_COMMENT_FILES = 10

/** POST /api/issues/[issueId]/comments — the files were uploaded first (`forComment`), then named here */
export const AddIssueCommentSchema = z
    .object({
        body: z.string().trim().max(5000, 'Keep a comment under 5,000 characters'),
        attachmentIds: z
            .array(z.string().uuid())
            .max(MAX_COMMENT_FILES, `Add at most ${MAX_COMMENT_FILES} files to a comment`)
            .default([]),
    })
    .refine((input) => input.body.length > 0 || input.attachmentIds.length > 0, {
        message: 'Write a comment or add a screenshot first',
        path: ['body'],
    })
export type AddIssueCommentInput = z.infer<typeof AddIssueCommentSchema>

export interface IssueAttachment {
    id: string
    fileName: string
    sizeBytes: number
    uploadedById: string | null
    uploadedByName: string | null
    createdAt: Date
    /**
     * Comment screenshots: a short-lived signed link that shows the image (thumbnails and the large view), made
     * with the comments; null or missing otherwise (and when it couldn't be made: use the download route)
     */
    previewUrl?: string | null
}

/** How long a screenshot's preview link works (the issue page reuses it until it is about to stop) */
export const ISSUE_FILE_PREVIEW_SECONDS = 60 * 60

/** The largest file an issue accepts */
export const MAX_ISSUE_ATTACHMENT_BYTES = 25 * 1024 * 1024

/** POST /api/issues/[issueId]/attachments/prepare */
export const PrepareIssueAttachmentSchema = z.object({
    fileName: z.string().trim().min(1).max(200),
    sizeBytes: z
        .number()
        .int()
        .min(1, 'That file is empty.')
        .max(MAX_ISSUE_ATTACHMENT_BYTES, 'That file is too big. The limit is 25 MB.'),
})
export type PrepareIssueAttachmentInput = z.infer<typeof PrepareIssueAttachmentSchema>

export interface PreparedIssueAttachment {
    storagePath: string
    uploadUrl: string
}

/** POST /api/issues/[issueId]/attachments — after the browser uploaded to the signed URL */
export const ConfirmIssueAttachmentSchema = z.object({
    fileName: z.string().trim().min(1).max(200),
    storagePath: z.string().min(1).max(400),
    /** For a comment about to be sent: the comment's activity line covers it, so none of its own */
    forComment: z.boolean().optional(),
})
export type ConfirmIssueAttachmentInput = z.infer<typeof ConfirmIssueAttachmentSchema>

/** People who may be @mentioned on an issue, and assigned (team only) */
export interface IssuePeople {
    team: IssuePerson[]
    /** The client's own people (viewers assigned to the client) */
    client: IssuePerson[]
}
