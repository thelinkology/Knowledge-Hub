import { z } from 'zod'

/*
 * The client calendar: the team's dates for a client. Events are all day (possibly several days) or timed
 * (one day, start and end time), and may repeat weekly or monthly until a date. Dates and times are wall-clock
 * values as entered (no time zone). Task and issue due dates show on the calendar too (read-only).
 */

export const EVENT_KINDS = ['meeting', 'workshop', 'milestone', 'deadline', 'go_live', 'other'] as const
export type EventKind = (typeof EVENT_KINDS)[number]

export const eventKindLabel: Record<EventKind, string> = {
    meeting: 'Meeting',
    workshop: 'Workshop',
    milestone: 'Milestone',
    deadline: 'Deadline',
    go_live: 'Go-live',
    other: 'Other',
}

/** The event's chip on the calendar (and its swatch in the legend) */
export const eventKindChipClass: Record<EventKind, string> = {
    meeting: 'bg-info-subtle text-gray-900 dark:text-gray-100',
    workshop: 'bg-primary-subtle text-gray-900 dark:text-gray-100',
    milestone: 'bg-success-subtle text-gray-900 dark:text-gray-100',
    deadline: 'bg-error-subtle text-gray-900 dark:text-gray-100',
    go_live: 'bg-gold-subtle text-gray-900 dark:text-gray-100',
    other: 'bg-gray-100 text-gray-900 dark:bg-gray-700 dark:text-gray-100',
}

/** A coloured bar down the chip's left edge */
export const eventKindAccentClass: Record<EventKind, string> = {
    meeting: 'border-info',
    workshop: 'border-primary',
    milestone: 'border-success',
    deadline: 'border-error',
    go_live: 'border-gold',
    other: 'border-gray-400',
}

export const EVENT_REPEATS = ['none', 'weekly', 'monthly'] as const
export type EventRepeat = (typeof EVENT_REPEATS)[number]

export const eventRepeatLabel: Record<EventRepeat, string> = {
    none: 'Doesn’t repeat',
    weekly: 'Every week',
    monthly: 'Every month',
}

export interface ClientEvent {
    id: string
    title: string
    notes: string
    kind: EventKind
    /** YYYY-MM-DD */
    startsOn: string
    /** YYYY-MM-DD (same as startsOn for a one-day event) */
    endsOn: string
    /** HH:mm, or null for an all-day event */
    startTime: string | null
    endTime: string | null
    location: string
    repeat: EventRepeat
    /** YYYY-MM-DD: the last day an occurrence may start */
    repeatUntil: string | null
    createdByName: string | null
    updatedAt: Date
}

/** Something with a due date shown on the calendar: a task or an issue */
export interface CalendarDueItem {
    kind: 'task' | 'issue'
    id: string
    code: string
    title: string
    /** YYYY-MM-DD */
    dueOn: string
    done: boolean
}

/** GET /api/clients/[clientId]/events */
export interface ClientCalendar {
    events: ClientEvent[]
    due: CalendarDueItem[]
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const isDate = (value: string) => DATE.test(value) && !Number.isNaN(Date.parse(value))
const optionalTime = z
    .string()
    .trim()
    .nullable()
    .transform((value) => value || null)
    .refine((value) => value === null || TIME.test(value), 'Pick a time')

/** Whole days from `a` to `b` (YYYY-MM-DD) */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)

/** POST /api/clients/[clientId]/events, PUT …/events/[eventId] */
export const SaveEventSchema = z
    .object({
        title: z.string().trim().min(2, 'Give the event a name').max(200),
        notes: z.string().max(5000).default(''),
        kind: z.enum(EVENT_KINDS),
        startsOn: z.string().refine(isDate, 'Pick a date'),
        endsOn: z.string().refine(isDate, 'Pick a date'),
        allDay: z.boolean(),
        startTime: optionalTime,
        endTime: optionalTime,
        location: z.string().trim().max(300).default(''),
        repeat: z.enum(EVENT_REPEATS),
        repeatUntil: z
            .string()
            .nullable()
            .transform((value) => value || null)
            .refine((value) => value === null || isDate(value), 'Pick a date'),
    })
    .superRefine((input, ctx) => {
        const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
        if (!isDate(input.startsOn) || !isDate(input.endsOn)) return
        if (input.endsOn < input.startsOn) issue('endsOn', 'The event can’t end before it starts')
        else if (daysBetween(input.startsOn, input.endsOn) > 366) issue('endsOn', 'Keep an event to a year at most')
        if (!input.allDay) {
            if (!input.startTime) issue('startTime', 'Pick a start time')
            if (!input.endTime) issue('endTime', 'Pick an end time')
            if (input.startTime && input.endTime && input.endTime <= input.startTime) {
                issue('endTime', 'End after it starts')
            }
            if (input.endsOn !== input.startsOn) issue('endsOn', 'A timed event starts and ends on the same day')
        }
        if (input.repeat !== 'none') {
            if (!input.repeatUntil) issue('repeatUntil', 'Say until when it repeats')
            else if (input.repeatUntil < input.startsOn) issue('repeatUntil', 'Repeat until a day after it starts')
            else if (daysBetween(input.startsOn, input.repeatUntil) > 731) {
                issue('repeatUntil', 'Repeat for two years at most')
            }
            const span = daysBetween(input.startsOn, input.endsOn)
            if (span >= (input.repeat === 'weekly' ? 7 : 28)) {
                issue('endsOn', 'Each occurrence must end before the next one starts')
            }
        }
    })
export type SaveEventInput = z.infer<typeof SaveEventSchema>
