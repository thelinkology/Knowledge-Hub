import { z } from 'zod'

/*
 * The client activity log: one entry per change on a client (server/actions/activity: recordActivity).
 * Entries about the issue log are shared with the client; viewers read those only.
 */

export const ACTIVITY_AREAS = ['task', 'issue', 'file', 'decision', 'event', 'build', 'hours'] as const
export type ActivityArea = (typeof ACTIVITY_AREAS)[number]

export const activityAreaLabel: Record<ActivityArea, string> = {
    task: 'Tasks',
    issue: 'Issues',
    file: 'Files',
    decision: 'Decisions',
    event: 'Calendar',
    build: 'Builds',
    hours: 'Hours',
}

/**
 * What happened, per area. `details` carries what the sentence needs:
 * - status_changed: { from, to }   - labels_added: { labels }   - assigned: { names }
 * - commented / mentioned: { excerpt }   - attached / uploaded / moved: { name | path, to?, version?, build? }
 * - created / reported / added / started / delivered / deleted / changed: { title }
 */
export type ActivityAction =
    | 'created'
    | 'reported'
    | 'added'
    | 'changed'
    | 'deleted'
    | 'status_changed'
    | 'labels_added'
    | 'assigned'
    | 'commented'
    | 'attached'
    | 'uploaded'
    | 'moved'
    | 'started'
    | 'delivered'

export interface ActivityDetails {
    title?: string
    from?: string
    to?: string
    labels?: string[]
    names?: string[]
    excerpt?: string
    /** Files sent with a comment */
    files?: number
    name?: string
    path?: string
    version?: number
    build?: string | null
}

export interface ActivityEntry {
    id: string
    clientId: string
    /** The client's name, where entries from several clients are listed together (Home's "Updates for you") */
    clientName?: string
    area: ActivityArea
    action: ActivityAction
    /** The task / issue / decision / event / file id (it may have been deleted since) */
    subjectId: string | null
    /** T-012, ISS-003, D-004, docs/spec.md, v02 … */
    subjectLabel: string
    details: ActivityDetails
    actorId: string | null
    actorName: string | null
    /** Whether the signed-in person was @mentioned */
    mentionsMe: boolean
    createdAt: Date
}

/** GET /api/clients/[clientId]/activity */
export const ActivityQuerySchema = z.object({
    areas: z
        .string()
        .optional()
        .transform((value) => (value ? value.split(',') : []))
        .pipe(z.array(z.enum(ACTIVITY_AREAS))),
    mentioned: z
        .enum(['true', 'false'])
        .optional()
        .transform((value) => value === 'true'),
    /** An ISO time: entries strictly older than it (the next page) */
    before: z.string().datetime({ offset: true }).optional(),
})
export type ActivityQuery = z.infer<typeof ActivityQuerySchema>

export interface ActivityPage {
    entries: ActivityEntry[]
    /** Pass as `before` for older entries; null when there are none */
    nextBefore: string | null
}

export const ACTIVITY_PAGE_SIZE = 50

/** Home's "Updates for you": the latest entries that concern the signed-in person (GET /api/me/activity) */
export const MY_UPDATES_LIMIT = 8
