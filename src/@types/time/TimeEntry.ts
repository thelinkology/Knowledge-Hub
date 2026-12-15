import { z } from 'zod'
import type { TaskStatus } from '@/@types/tasks/ClientTask'

/*
 * Time tracking: the team's hours per client, logged on the client's main tasks (never on a subtask), and the hours
 * each client has bought (its bucket: one or more lines). "Scoped" hours draw from the bucket; hours that are not
 * scoped are tracked and reported but don't. Durations are whole minutes everywhere; days are YYYY-MM-DD.
 *
 * A week is submitted for approval as a timesheet. While it is pending or approved its hours can't change; the person
 * can withdraw it until it is approved, and an approver can send it back. Not submitted = no timesheet.
 */

export const TIMESHEET_STATUSES = ['pending', 'approved', 'returned'] as const
export type TimesheetStatus = (typeof TIMESHEET_STATUSES)[number]

export const timesheetStatusLabel: Record<TimesheetStatus, string> = {
    pending: 'Pending approval',
    approved: 'Approved',
    returned: 'Sent back',
}

export interface Timesheet {
    /** A new one each time the week is submitted */
    id: string
    /** The week's Monday */
    weekStart: string
    status: TimesheetStatus
    submittedAt: Date
    decidedByName: string | null
    decidedAt: Date | null
    /** The approver's words: why it was sent back */
    note: string
}

export interface TimeTask {
    id: string
    /** T-001 */
    code: string
    title: string
    clientId: string
    clientName: string
}

/** A main task hours can be logged on (GET /api/time/tasks) */
export interface TimeTaskOption extends TimeTask {
    status: TaskStatus
}

export interface TimeEntry {
    id: string
    task: TimeTask
    /** null once the person's account is gone */
    personId: string | null
    personName: string
    spentOn: string
    minutes: number
    note: string
    scoped: boolean
    /** Its week's timesheet; null = not submitted */
    approval: TimesheetStatus | null
    updatedAt: Date
}

/** GET /api/time/week: the signed-in person's own entries, Monday to Sunday */
export interface TimeWeek {
    /** The Monday */
    start: string
    entries: TimeEntry[]
    /** null = not submitted (or withdrawn) */
    timesheet: Timesheet | null
}

/** The signed-in person's running timer (GET /api/time/timer: null when none is) */
export interface RunningTimer {
    task: TimeTask
    note: string
    scoped: boolean
    startedAt: Date
}

export const MAX_ENTRY_MINUTES = 24 * 60
const MAX_NOTE = 500

const day = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date')
    .refine((value) => !Number.isNaN(Date.parse(value)), 'Pick a date')
const note = z.string().trim().max(MAX_NOTE, `Keep the description under ${MAX_NOTE} characters`).default('')
const taskId = z.string({ required_error: 'Pick a task' }).uuid('Pick a task')

/** GET /api/time/week?start= (any day of the week) */
export const TimeWeekQuerySchema = z.object({ start: day })

/** POST /api/time/entries, PUT /api/time/entries/[entryId] */
export const SaveTimeEntrySchema = z.object({
    taskId,
    spentOn: day,
    minutes: z
        .number({ invalid_type_error: 'Enter the hours, like 1.5 or 1:30' })
        .int()
        .min(1, 'Enter the hours, like 1.5 or 1:30')
        .max(MAX_ENTRY_MINUTES, 'A day has 24 hours at most'),
    note,
    scoped: z.boolean().default(true),
})
export type SaveTimeEntryInput = z.infer<typeof SaveTimeEntrySchema>

/** POST /api/time/timer (start), PUT (change what the running timer is for) */
export const TimerSchema = z.object({ taskId, note, scoped: z.boolean().default(true) })
export type TimerInput = z.infer<typeof TimerSchema>

/** POST /api/time/timer/stop: the person's own date, which the server can't know */
export const StopTimerSchema = z.object({ spentOn: day })
export type StopTimerInput = z.infer<typeof StopTimerSchema>

// ── Approvals ─────────────────────────────────────────────────────────────────────────────────────

/** A submitted week, as approvers see it */
export interface TeamTimesheet extends Timesheet {
    /** null once the person's account is gone */
    personId: string | null
    personName: string
    scopedMinutes: number
    otherMinutes: number
}

/** GET /api/time/timesheets/[timesheetId] */
export interface TimesheetDetail {
    timesheet: TeamTimesheet
    entries: TimeEntry[]
}

/** POST /api/time/timesheets (submit), DELETE /api/time/timesheets?start= (withdraw): any day of the week */
export const TimesheetWeekSchema = z.object({ start: day })

/** GET /api/time/timesheets */
export const TimesheetsQuerySchema = z.object({
    status: z.enum(TIMESHEET_STATUSES).default('pending'),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
})
export type TimesheetsQuery = z.infer<typeof TimesheetsQuerySchema>

/** Why a timesheet is sent back */
export const ReturnNoteSchema = z
    .string()
    .trim()
    .min(1, 'Say what needs to change')
    .max(MAX_NOTE, `Keep the note under ${MAX_NOTE} characters`)

/** PUT /api/time/timesheets/[timesheetId] */
export const DecideTimesheetSchema = z.discriminatedUnion('decision', [
    z.object({ decision: z.literal('approve') }),
    z.object({ decision: z.literal('return'), note: ReturnNoteSchema }),
])
export type DecideTimesheetInput = z.infer<typeof DecideTimesheetSchema>

// ── Hours buckets ─────────────────────────────────────────────────────────────────────────────────

/** One line of a client's bucket: hours bought (the first purchase, a top-up) */
export interface HourBucket {
    id: string
    name: string
    minutes: number
    startsOn: string
    note: string
    createdByName: string | null
}

/** A client's bucket and what has been used of it, all time */
export interface ClientHours {
    clientId: string
    clientName: string
    /** 0 = no bucket */
    bucketMinutes: number
    scopedMinutes: number
    otherMinutes: number
}

/** GET /api/clients/[clientId]/hours */
export interface ClientHoursDetail {
    hours: ClientHours
    buckets: HourBucket[]
}

/** POST /api/clients/[clientId]/hours/buckets, PUT …/buckets/[bucketId] */
export const SaveHourBucketSchema = z.object({
    name: z.string().trim().min(1, 'Name these hours, like Phase 1 or Top-up').max(120),
    minutes: z
        .number({ invalid_type_error: 'Enter the hours bought' })
        .int()
        .min(1, 'Enter the hours bought')
        .max(6_000_000, 'Enter 100,000 hours at most'),
    startsOn: day,
    note,
})
export type SaveHourBucketInput = z.infer<typeof SaveHourBucketSchema>

// ── Reports ───────────────────────────────────────────────────────────────────────────────────────

const optionalId = z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(z.string().uuid().optional())
const optionalDay = z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(day.optional())

const reportFilters = {
    /** Either end may be left open */
    from: optionalDay,
    to: optionalDay,
    clientId: optionalId,
    personId: optionalId,
}

/** GET /api/time/report */
export const TimeReportQuerySchema = z.object(reportFilters)
export type TimeReportQuery = z.infer<typeof TimeReportQuerySchema>

/** GET /api/time/entries */
export const TimeEntriesQuerySchema = z.object({
    ...reportFilters,
    page: z.coerce.number().int().min(1).max(100_000).default(1),
})
export type TimeEntriesQuery = z.infer<typeof TimeEntriesQuerySchema>

export const TIME_EXPORT_FORMATS = ['xlsx', 'csv'] as const
export type TimeExportFormat = (typeof TIME_EXPORT_FORMATS)[number]

/** GET /api/time/export */
export const TimeExportQuerySchema = z.object({ ...reportFilters, format: z.enum(TIME_EXPORT_FORMATS) })
export type TimeExportQuery = z.infer<typeof TimeExportQuerySchema>

/** Minutes that draw from the bucket, and those that don't */
export interface TimeSplit {
    scoped: number
    other: number
}

export interface TimeReport {
    scopedMinutes: number
    otherMinutes: number
    entries: number
    byDay: (TimeSplit & { day: string })[]
    /** Most hours first (so are the two below) */
    byClient: (TimeSplit & { id: string; name: string })[]
    byTask: (TimeSplit & TimeTaskOption)[]
    byPerson: (TimeSplit & { id: string | null; name: string })[]
}
