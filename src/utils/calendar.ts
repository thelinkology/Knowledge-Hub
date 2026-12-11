import dayjs from 'dayjs'

/*
 * The client calendar's layout, as pure functions over "YYYY-MM-DD" date keys and "HH:mm" times (wall
 * clock, no time zone): the days a view shows, the occurrences of repeating events, the lanes multi-day
 * bars take in a week row, and the columns overlapping timed events take in a day.
 * Weeks start on Sunday.
 */

export type CalendarView = 'month' | 'week' | 'day'

/** Something on the calendar: a day range, with times when it's timed */
export interface CalendarSpan {
    id: string
    /** YYYY-MM-DD */
    startsOn: string
    /** YYYY-MM-DD */
    endsOn: string
    /** HH:mm, or null for all day */
    startTime: string | null
    endTime: string | null
}

export interface RepeatingSpan extends CalendarSpan {
    repeat: 'none' | 'weekly' | 'monthly'
    repeatUntil: string | null
}

/** One occurrence of an item (a repeating event has several) */
export interface Occurrence<T extends CalendarSpan> {
    /** Unique per occurrence: `<id>:<startsOn>` */
    key: string
    item: T
    startsOn: string
    endsOn: string
}

export const dateKey = (value: dayjs.Dayjs | Date | string) => dayjs(value).format('YYYY-MM-DD')
export const addDays = (key: string, days: number) => dateKey(dayjs(key).add(days, 'day'))
/** Whole days from `a` to `b` */
export const daysBetween = (a: string, b: string) => dayjs(b).startOf('day').diff(dayjs(a).startOf('day'), 'day')

/** The 7 days of the week (Sunday first) that holds `anchor` */
export function weekOf(anchor: string): string[] {
    const sunday = dayjs(anchor).subtract(dayjs(anchor).day(), 'day')
    return Array.from({ length: 7 }, (_, i) => dateKey(sunday.add(i, 'day')))
}

/** The month of `anchor` as whole weeks (Sunday to Saturday): 4 to 6 rows of 7 days */
export function monthGrid(anchor: string): string[][] {
    const first = dayjs(anchor).startOf('month')
    const last = dayjs(anchor).endOf('month')
    const weeks: string[][] = []
    for (let day = dateKey(first); day <= dateKey(last); day = addDays(day, 7)) weeks.push(weekOf(day))
    // The last week may have started before the month's last day but not been reached by the 7-day step
    if (weeks.at(-1)!.at(-1)! < dateKey(last)) weeks.push(weekOf(dateKey(last)))
    return weeks
}

/** The first and last day a view shows */
export function viewRange(view: CalendarView, anchor: string): { start: string; end: string } {
    if (view === 'day') return { start: anchor, end: anchor }
    if (view === 'week') {
        const days = weekOf(anchor)
        return { start: days[0], end: days[6] }
    }
    const weeks = monthGrid(anchor)
    return { start: weeks[0][0], end: weeks.at(-1)![6] }
}

/** The anchor one view earlier (-1) or later (1) */
export function shiftAnchor(view: CalendarView, anchor: string, direction: -1 | 1): string {
    if (view === 'month') return dateKey(dayjs(anchor).startOf('month').add(direction, 'month'))
    return addDays(anchor, view === 'week' ? 7 * direction : direction)
}

/** "December 2026" · "6 – 12 Dec 2026" · "Monday, 7 December 2026" */
export function viewTitle(view: CalendarView, anchor: string): string {
    if (view === 'month') return dayjs(anchor).format('MMMM YYYY')
    if (view === 'day') return dayjs(anchor).format('dddd, D MMMM YYYY')
    const days = weekOf(anchor)
    const [start, end] = [dayjs(days[0]), dayjs(days[6])]
    if (start.year() !== end.year()) return `${start.format('D MMM YYYY')} – ${end.format('D MMM YYYY')}`
    if (start.month() !== end.month()) return `${start.format('D MMM')} – ${end.format('D MMM YYYY')}`
    return `${start.format('D')} – ${end.format('D MMM YYYY')}`
}

const overlaps = (startsOn: string, endsOn: string, rangeStart: string, rangeEnd: string) =>
    startsOn <= rangeEnd && endsOn >= rangeStart

/**
 * The occurrences of `item` that overlap `rangeStart`…`rangeEnd`. Weekly events repeat every 7 days;
 * monthly ones on the same day of the month (months without that day are skipped). None starts after
 * `repeatUntil`.
 */
export function occurrences<T extends RepeatingSpan>(item: T, rangeStart: string, rangeEnd: string): Occurrence<T>[] {
    const span = daysBetween(item.startsOn, item.endsOn)
    const at = (startsOn: string): Occurrence<T> => ({
        key: `${item.id}:${startsOn}`,
        item,
        startsOn,
        endsOn: addDays(startsOn, span),
    })
    if (item.repeat === 'none' || !item.repeatUntil) {
        return overlaps(item.startsOn, item.endsOn, rangeStart, rangeEnd) ? [at(item.startsOn)] : []
    }
    const last = item.repeatUntil < rangeEnd ? item.repeatUntil : rangeEnd
    const found: Occurrence<T>[] = []
    if (item.repeat === 'weekly') {
        // Skip straight to the first week that can reach the range
        const skip = Math.max(0, Math.floor((daysBetween(item.startsOn, rangeStart) - span) / 7))
        for (let start = addDays(item.startsOn, skip * 7); start <= last; start = addDays(start, 7)) {
            if (overlaps(start, addDays(start, span), rangeStart, rangeEnd)) found.push(at(start))
        }
        return found
    }
    const first = dayjs(item.startsOn)
    for (let month = 0; month <= 25; month++) {
        const candidate = first.add(month, 'month')
        const start = dateKey(candidate)
        if (start > last) break
        if (candidate.date() !== first.date()) continue
        if (overlaps(start, addDays(start, span), rangeStart, rangeEnd)) found.push(at(start))
    }
    return found
}

/** Timed first by time, then all-day; longer spans before shorter ones */
const compareOccurrences = <T extends CalendarSpan>(a: Occurrence<T>, b: Occurrence<T>) =>
    a.startsOn.localeCompare(b.startsOn) ||
    daysBetween(b.startsOn, b.endsOn) - daysBetween(a.startsOn, a.endsOn) ||
    Number(!!a.item.startTime) - Number(!!b.item.startTime) ||
    (a.item.startTime ?? '').localeCompare(b.item.startTime ?? '') ||
    a.key.localeCompare(b.key)

/**
 * The first occurrence across `items` that starts on `today` or later (one already under way doesn't count);
 * null when nothing is left. On the same day: all day first, then by start time.
 */
export function nextOccurrence<T extends RepeatingSpan>(items: readonly T[], today: string): Occurrence<T> | null {
    let next: Occurrence<T> | null = null
    for (const item of items) {
        const lastStart = item.repeat !== 'none' && item.repeatUntil ? item.repeatUntil : item.startsOn
        if (lastStart < today) continue
        const first = occurrences(item, today, lastStart).find((o) => o.startsOn >= today)
        if (first && (!next || compareOccurrences(first, next) < 0)) next = first
    }
    return next
}

/** An occurrence's bar in a week row: from column `startCol` (0 = Sunday) for `span` days, on lane `lane` */
export interface WeekSegment<T extends CalendarSpan> {
    occurrence: Occurrence<T>
    startCol: number
    span: number
    lane: number
    /** It started before this week / goes on after it (the bar's ends are squared off) */
    continuesBefore: boolean
    continuesAfter: boolean
}

/**
 * The bars of a week row (month view, or the week view's all-day row): each occurrence on the first lane
 * free across all its days, so multi-day events stay one bar.
 */
export function layoutWeek<T extends CalendarSpan>(items: Occurrence<T>[], days: string[]): WeekSegment<T>[] {
    const [first, last] = [days[0], days[days.length - 1]]
    const lanes: number[] = [] // per lane: the last column taken
    return items
        .filter((o) => overlaps(o.startsOn, o.endsOn, first, last))
        .sort(compareOccurrences)
        .map((occurrence) => {
            const startCol = Math.max(0, daysBetween(first, occurrence.startsOn))
            const endCol = Math.min(days.length - 1, daysBetween(first, occurrence.endsOn))
            let lane = lanes.findIndex((taken) => taken < startCol)
            if (lane < 0) lane = lanes.length
            lanes[lane] = endCol
            return {
                occurrence,
                startCol,
                span: endCol - startCol + 1,
                lane,
                continuesBefore: occurrence.startsOn < first,
                continuesAfter: occurrence.endsOn > last,
            }
        })
}

/** How many bars on each day (0 = Sunday) are past the lanes shown ("+2 more") */
export function hiddenPerDay<T extends CalendarSpan>(segments: WeekSegment<T>[], shownLanes: number, dayCount = 7) {
    const hidden = Array.from({ length: dayCount }, () => 0)
    for (const s of segments) {
        if (s.lane < shownLanes) continue
        for (let col = s.startCol; col < s.startCol + s.span; col++) hidden[col]++
    }
    return hidden
}

export const minutesOf = (time: string) => {
    const [h, m] = time.split(':').map(Number)
    return h * 60 + m
}

/** A timed occurrence in a day column: minutes from midnight, and its share of the width where events overlap */
export interface DayBlock<T extends CalendarSpan> {
    occurrence: Occurrence<T>
    startMin: number
    endMin: number
    column: number
    columns: number
}

/** Places a day's timed occurrences side by side where they overlap (each group of overlaps shares the width) */
export function layoutDay<T extends CalendarSpan>(items: Occurrence<T>[], minMinutes = 30): DayBlock<T>[] {
    const timed = items
        .filter((o) => o.item.startTime && o.item.endTime)
        .map((occurrence) => {
            const startMin = minutesOf(occurrence.item.startTime!)
            return {
                occurrence,
                startMin,
                endMin: Math.max(minutesOf(occurrence.item.endTime!), startMin + minMinutes),
                column: 0,
                columns: 1,
            }
        })
        .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin)

    let group: DayBlock<T>[] = []
    let groupEnd = -1
    const closeGroup = () => {
        const columns = Math.max(1, ...group.map((b) => b.column + 1))
        for (const block of group) block.columns = columns
        group = []
    }
    for (const block of timed) {
        if (block.startMin >= groupEnd) {
            closeGroup()
            groupEnd = -1
        }
        // The first column whose last block has ended
        const taken = new Set(group.filter((b) => b.endMin > block.startMin).map((b) => b.column))
        let column = 0
        while (taken.has(column)) column++
        block.column = column
        group.push(block)
        groupEnd = Math.max(groupEnd, block.endMin)
    }
    closeGroup()
    return timed
}

/** "11a", "5:30p", "12p" */
export function shortTime(time: string) {
    const [h, m] = time.split(':').map(Number)
    const hour = h % 12 || 12
    return `${hour}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'a' : 'p'}`
}

/** "10:00 – 11:30" */
export const timeRange = (start: string | null, end: string | null) => (start && end ? `${start} – ${end}` : 'All day')
