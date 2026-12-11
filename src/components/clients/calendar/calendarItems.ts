import { occurrences, type Occurrence, type RepeatingSpan } from '@/utils/calendar'
import type { CalendarDueItem, ClientCalendar, ClientEvent } from '@/@types/calendar/ClientEvent'

/** Something drawn on the calendar: an event, or a task or issue due that day */
export interface CalendarItem extends RepeatingSpan {
    title: string
    source: { kind: 'event'; event: ClientEvent } | { kind: 'due'; due: CalendarDueItem }
}

export type CalendarOccurrence = Occurrence<CalendarItem>

/** Every occurrence the client's calendar has between two days (events first expanded, then due dates) */
export function calendarOccurrences(calendar: ClientCalendar, start: string, end: string): CalendarOccurrence[] {
    const items: CalendarItem[] = [
        ...calendar.events.map((event) => ({
            id: event.id,
            title: event.title,
            startsOn: event.startsOn,
            endsOn: event.endsOn,
            startTime: event.startTime,
            endTime: event.endTime,
            repeat: event.repeat,
            repeatUntil: event.repeatUntil,
            source: { kind: 'event' as const, event },
        })),
        ...calendar.due.map((due) => ({
            id: `${due.kind}-${due.id}`,
            title: `${due.code} ${due.title}`,
            startsOn: due.dueOn,
            endsOn: due.dueOn,
            startTime: null,
            endTime: null,
            repeat: 'none' as const,
            repeatUntil: null,
            source: { kind: 'due' as const, due },
        })),
    ]
    return items.flatMap((item) => occurrences(item, start, end))
}
