import { addDays, occurrences, type RepeatingSpan } from '@/utils/calendar'
import type { EventKind } from '@/@types/calendar/ClientEvent'
import type { HomeAgendaItem, HomeWorkItem } from '@/@types/reports/Overview'

/** How far ahead Home's "Coming up" looks (today included) */
export const COMING_UP_DAYS = 7
/** Most entries "Coming up" lists */
export const COMING_UP_LIMIT = 12
/** "Resolved lately" on a client account's home */
export const RESOLVED_WINDOW_DAYS = 30

/**
 * "My work" order: overdue first (longest overdue at the top), then by due date, then undated ones; ties by
 * code, so the list doesn't shuffle between loads
 */
export function sortMyWork(items: readonly HomeWorkItem[]): HomeWorkItem[] {
    return [...items].sort(
        (a, b) =>
            Number(!a.dueOn) - Number(!b.dueOn) ||
            (a.dueOn ?? '').localeCompare(b.dueOn ?? '') ||
            a.clientName.localeCompare(b.clientName) ||
            a.code.localeCompare(b.code, undefined, { numeric: true }),
    )
}

export interface AgendaEvent extends RepeatingSpan {
    title: string
    kind: EventKind
    clientId: string
    clientName: string
}

export interface AgendaDue {
    kind: 'task' | 'issue'
    id: string
    code: string
    title: string
    clientId: string
    clientName: string
    /** YYYY-MM-DD */
    dueOn: string
}

/**
 * Home's "Coming up": every event occurrence and due date from `today` for `days` days, by day; on a day, all-day
 * entries first (due dates last), then by start time. Something already under way still shows on today.
 */
export function comingUp(
    events: readonly AgendaEvent[],
    due: readonly AgendaDue[],
    today: string,
    days = COMING_UP_DAYS,
    limit = COMING_UP_LIMIT,
): HomeAgendaItem[] {
    const end = addDays(today, days - 1)
    const fromEvents: HomeAgendaItem[] = events.flatMap((event) =>
        occurrences(event, today, end).map((occurrence) => ({
            key: occurrence.key,
            kind: 'event' as const,
            id: event.id,
            title: event.title,
            code: null,
            clientId: event.clientId,
            clientName: event.clientName,
            // An occurrence that began before today is listed on today
            startsOn: occurrence.startsOn < today ? today : occurrence.startsOn,
            endsOn: occurrence.endsOn,
            startTime: event.startTime,
            endTime: event.endTime,
            eventKind: event.kind,
        })),
    )
    const fromDue: HomeAgendaItem[] = due
        .filter((item) => item.dueOn >= today && item.dueOn <= end)
        .map((item) => ({
            key: `${item.kind}:${item.id}`,
            kind: item.kind,
            id: item.id,
            title: item.title,
            code: item.code,
            clientId: item.clientId,
            clientName: item.clientName,
            startsOn: item.dueOn,
            endsOn: item.dueOn,
            startTime: null,
            endTime: null,
            eventKind: null,
        }))
    const rank = (item: HomeAgendaItem) => (item.kind !== 'event' ? 2 : item.startTime ? 1 : 0)
    return [...fromEvents, ...fromDue]
        .sort(
            (a, b) =>
                a.startsOn.localeCompare(b.startsOn) ||
                rank(a) - rank(b) ||
                (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
                a.title.localeCompare(b.title),
        )
        .slice(0, limit)
}
