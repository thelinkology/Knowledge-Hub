import { z } from 'zod'

/*
 * The client decision log (D-001, D-002 …): what was decided, by whom, when and where. Every change is a
 * numbered version that can be restored. Decisions are withdrawn or superseded, never deleted.
 */

export const DECISION_STATUSES = ['open', 'agreed', 'superseded', 'withdrawn'] as const
export type DecisionStatus = (typeof DECISION_STATUSES)[number]

export const decisionStatusLabel: Record<DecisionStatus, string> = {
    open: 'Open',
    agreed: 'Agreed',
    superseded: 'Superseded',
    withdrawn: 'Withdrawn',
}

export const decisionStatusTagClass: Record<DecisionStatus, string> = {
    open: 'bg-warning-subtle text-warning border-transparent',
    agreed: 'bg-success-subtle text-success border-transparent',
    superseded: 'bg-gray-100 text-gray-500 border-transparent dark:bg-gray-700 dark:text-gray-300',
    withdrawn: 'bg-gray-100 text-gray-500 border-transparent dark:bg-gray-700 dark:text-gray-300',
}

export interface ClientDecision {
    id: string
    number: number
    /** D-001 */
    code: string
    title: string
    /** Markdown */
    details: string
    decidedBy: string
    /** YYYY-MM-DD */
    decidedOn: string | null
    source: string
    status: DecisionStatus
    buildId: string | null
    buildTag: string | null
    version: number
    updatedAt: Date
    updatedByName: string | null
}

export interface DecisionRevision {
    id: string
    version: number
    title: string
    details: string
    decidedBy: string
    decidedOn: string | null
    source: string
    status: DecisionStatus
    savedByName: string | null
    createdAt: Date
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** POST /api/clients/[clientId]/decisions, PUT …/decisions/[decisionId] */
export const SaveDecisionSchema = z.object({
    title: z.string().trim().min(2, 'Say what was decided').max(200),
    details: z.string().max(20000).default(''),
    decidedBy: z.string().trim().max(200).default(''),
    decidedOn: z
        .string()
        .trim()
        .nullable()
        .transform((value) => value || null)
        .refine((value) => value === null || (DATE.test(value) && !Number.isNaN(Date.parse(value))), 'Pick a date'),
    source: z.string().trim().max(300).default(''),
    status: z.enum(DECISION_STATUSES),
    buildId: z.string().uuid().nullable(),
    /** The version the editor started from; null for a new decision */
    expectedVersion: z.number().int().positive().nullable(),
})
export type SaveDecisionInput = z.infer<typeof SaveDecisionSchema>
