import dayjs from 'dayjs'
import { addDays, daysBetween } from '@/utils/calendar'
import { mondayOf } from '@/utils/gantt'
import {
    MAX_ENTRY_MINUTES,
    type ClientHours,
    type TimeEntry,
    type TimesheetStatus,
    type TimeSplit,
    type TimeTask,
    type TimeWeek,
} from '@/@types/time/TimeEntry'

/*
 * Time tracking: reading and writing hours, the week's timesheet, the entries by day, how much of a client's bucket
 * is left, the periods a report covers and the bars of its hours-over-time chart. Weeks start on Monday.
 */

// ── Hours as text ─────────────────────────────────────────────────────────────────────────────────

/**
 * What someone typed as hours, in minutes: "7", "7.5", "7,5", "7:30", "7h", "7h 30m", "45m". Empty is 0; anything
 * else (or more than `max`) is null. A comma is a decimal one, except before three digits: "1,000" is a thousand.
 */
export function parseHours(text: string, max = MAX_ENTRY_MINUTES): number | null {
    const value = text
        .trim()
        .toLowerCase()
        .replace(/^\d{1,3}(,\d{3})+(?!\d)/, (thousands) => thousands.replaceAll(',', ''))
    if (!value) return 0
    let minutes: number | null = null
    const clock = /^(\d+):([0-5]?\d)$/.exec(value)
    const decimal = /^(\d+(?:[.,]\d*)?|[.,]\d+)\s*(?:h|hrs?|hours?)?$/.exec(value)
    const units = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/.exec(value)
    if (clock) minutes = Number(clock[1]) * 60 + Number(clock[2])
    else if (decimal) minutes = Math.round(Number(decimal[1].replace(',', '.')) * 60)
    else if (units) minutes = Number(units[1] ?? 0) * 60 + Number(units[2] ?? 0)
    return minutes === null || !Number.isFinite(minutes) || minutes > max ? null : minutes
}

/** 450 → "7:30" */
export const formatHours = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`

/** Hours as a number with two decimals at most: 450 → 7.5 */
export const toHours = (minutes: number) => Math.round((minutes / 60) * 100) / 100

/** 450 → "7.5 h", 90000 → "1,500 h" */
export const hoursLabel = (minutes: number) => `${toHours(minutes).toLocaleString('en-US')} h`

/** A running timer: 5025 seconds → "1:23:45" */
export function formatElapsed(seconds: number): string {
    const whole = Math.max(0, Math.floor(seconds))
    const two = (n: number) => String(n).padStart(2, '0')
    return `${Math.floor(whole / 3600)}:${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`
}

// ── The week ──────────────────────────────────────────────────────────────────────────────────────

/** Monday to Sunday */
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i))

/** "30 Nov – 6 Dec 2026" */
export function weekRange(start: string): string {
    const end = dayjs(addDays(start, 6))
    const first = dayjs(start)
    const format = first.year() !== end.year() ? 'D MMM YYYY' : first.month() !== end.month() ? 'D MMM' : 'D'
    return `${first.format(format)} – ${end.format('D MMM YYYY')}`
}

/** "This week", "Last week" or the dates */
export function weekTitle(start: string, today: string): string {
    const thisWeek = mondayOf(today)
    if (start === thisWeek) return 'This week'
    return start === addDays(thisWeek, -7) ? 'Last week' : weekRange(start)
}

export interface TimesheetRow {
    task: TimeTask
    /** Entries by day (a day without any is left out) */
    cells: Record<string, TimeEntry[]>
    total: number
}

export const sumMinutes = (entries: readonly { minutes: number }[]) => entries.reduce((sum, e) => sum + e.minutes, 0)

const byTask = (a: TimeTask, b: TimeTask) =>
    a.clientName.localeCompare(b.clientName) ||
    a.code.localeCompare(b.code, undefined, { numeric: true }) ||
    a.id.localeCompare(b.id)

/** One row per task with hours this week, then per task added by hand (`extra`) that has none yet */
export function timesheetRows(entries: readonly TimeEntry[], extra: readonly TimeTask[] = []): TimesheetRow[] {
    const rows = new Map<string, TimesheetRow>()
    for (const entry of entries) {
        const row = rows.get(entry.task.id) ?? { task: entry.task, cells: {}, total: 0 }
        row.cells[entry.spentOn] = [...(row.cells[entry.spentOn] ?? []), entry]
        row.total += entry.minutes
        rows.set(entry.task.id, row)
    }
    for (const task of extra) if (!rows.has(task.id)) rows.set(task.id, { task, cells: {}, total: 0 })
    return [...rows.values()].sort((a, b) => byTask(a.task, b.task))
}

/** The week with a saved entry in its place (a new one last); an entry moved to another week leaves it */
export function placeEntry(week: TimeWeek, entry: TimeEntry): TimeWeek {
    const inWeek = entry.spentOn >= week.start && entry.spentOn <= addDays(week.start, 6)
    const at = week.entries.findIndex((e) => e.id === entry.id)
    if (!inWeek) return at < 0 ? week : { ...week, entries: week.entries.filter((e) => e.id !== entry.id) }
    return { ...week, entries: at < 0 ? [...week.entries, entry] : week.entries.map((e, i) => (i === at ? entry : e)) }
}

export interface TimeDay {
    day: string
    entries: TimeEntry[]
    total: number
}

/** Entries by day, the latest day first; a day's entries keep the order given */
export function entriesByDay(entries: readonly TimeEntry[]): TimeDay[] {
    const days = new Map<string, TimeEntry[]>()
    for (const entry of entries) days.set(entry.spentOn, [...(days.get(entry.spentOn) ?? []), entry])
    return [...days]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([day, list]) => ({ day, entries: list, total: sumMinutes(list) }))
}

/** A submitted or approved week's hours don't change (the database refuses it too) */
export const isWeekLocked = (status: TimesheetStatus | null | undefined) =>
    status === 'pending' || status === 'approved'

// ── Buckets ───────────────────────────────────────────────────────────────────────────────────────

/** From this share of the bucket on, it is running low */
export const BUCKET_LOW = 0.8

export interface BucketState {
    /** Minutes left; negative = over the bucket */
    remaining: number
    /** Share used: 1 = all of it, above 1 = over */
    used: number
    state: 'none' | 'ok' | 'low' | 'over'
}

/** How much of the client's bucket its scoped hours have used */
export function bucketState({
    bucketMinutes,
    scopedMinutes,
}: Pick<ClientHours, 'bucketMinutes' | 'scopedMinutes'>): BucketState {
    if (!bucketMinutes) return { remaining: 0, used: 0, state: 'none' }
    const used = scopedMinutes / bucketMinutes
    return {
        remaining: bucketMinutes - scopedMinutes,
        used,
        state: used > 1 ? 'over' : used >= BUCKET_LOW ? 'low' : 'ok',
    }
}

const ATTENTION: Record<BucketState['state'], number> = { over: 0, low: 1, ok: 2, none: 3 }

/** Clients by how soon their bucket needs attention: over, running low, the rest by share used, then without one */
export const byAttention = (a: ClientHours, b: ClientHours) => {
    const [first, second] = [bucketState(a), bucketState(b)]
    return (
        ATTENTION[first.state] - ATTENTION[second.state] ||
        second.used - first.used ||
        a.clientName.localeCompare(b.clientName)
    )
}

// ── Reports ───────────────────────────────────────────────────────────────────────────────────────

export const REPORT_PERIODS = [
    'this-week',
    'last-week',
    'this-month',
    'last-month',
    'this-quarter',
    'this-year',
    'all',
    'custom',
] as const
export type ReportPeriod = (typeof REPORT_PERIODS)[number]

export const reportPeriodLabel: Record<ReportPeriod, string> = {
    'this-week': 'This week',
    'last-week': 'Last week',
    'this-month': 'This month',
    'last-month': 'Last month',
    'this-quarter': 'This quarter',
    'this-year': 'This year',
    all: 'All time',
    custom: 'Custom dates',
}

export interface DayRange {
    from?: string
    to?: string
}

/** The days a preset covers, whole weeks, months … (all time is open at both ends; custom is the caller's) */
export function periodRange(period: Exclude<ReportPeriod, 'custom'>, today: string): DayRange {
    const key = (date: dayjs.Dayjs) => date.format('YYYY-MM-DD')
    const now = dayjs(today)
    const month = (first: dayjs.Dayjs, months = 1) => ({
        from: key(first),
        to: addDays(key(first.add(months, 'month')), -1),
    })
    switch (period) {
        case 'this-week':
            return { from: mondayOf(today), to: addDays(mondayOf(today), 6) }
        case 'last-week':
            return { from: addDays(mondayOf(today), -7), to: addDays(mondayOf(today), -1) }
        case 'this-month':
            return month(now.startOf('month'))
        case 'last-month':
            return month(now.startOf('month').subtract(1, 'month'))
        case 'this-quarter':
            return month(now.startOf('month').subtract(now.month() % 3, 'month'), 3)
        case 'this-year':
            return month(now.startOf('year'), 12)
        case 'all':
            return {}
    }
}

export interface HoursBin extends TimeSplit {
    /** Its first day */
    key: string
    /** Under the bar: "14", "14 Dec", "Dec" */
    label: string
    /** In full: "Mon 14 Dec 2026", "14 – 20 Dec 2026", "December 2026" */
    title: string
}

/** Up to this many days the chart has a bar per day; then per week, then (from half a year) per month */
const DAILY_UP_TO = 31
const WEEKLY_UP_TO = 183

/**
 * The hours-over-time chart's bars, empty ones included. An open end is the first or last day with hours; weeks and
 * months at the edges hold only the days inside the period.
 */
export function hoursBins(byDay: readonly (TimeSplit & { day: string })[], { from, to }: DayRange): HoursBin[] {
    const first = from ?? byDay[0]?.day
    const last = to ?? byDay.at(-1)?.day
    if (!first || !last || last < first) return []
    const days = daysBetween(first, last) + 1
    const unit = days <= DAILY_UP_TO ? 'day' : days <= WEEKLY_UP_TO ? 'week' : 'month'
    const startOf = (day: string) => (unit === 'day' ? day : unit === 'week' ? mondayOf(day) : `${day.slice(0, 7)}-01`)
    const bins = new Map<string, HoursBin>()
    const spansYears = first.slice(0, 4) !== last.slice(0, 4)
    for (let key = startOf(first); key <= last;) {
        const date = dayjs(key)
        const next =
            unit === 'month' ? date.add(1, 'month').format('YYYY-MM-DD') : addDays(key, unit === 'week' ? 7 : 1)
        bins.set(key, {
            key,
            label: date.format(
                unit === 'month' ? (spansYears ? 'MMM YY' : 'MMM') : unit === 'week' || days > 7 ? 'D MMM' : 'ddd D',
            ),
            title:
                unit === 'month'
                    ? date.format('MMMM YYYY')
                    : unit === 'week'
                      ? `${date.format('D MMM')} – ${dayjs(addDays(key, 6)).format('D MMM YYYY')}`
                      : date.format('ddd D MMM YYYY'),
            scoped: 0,
            other: 0,
        })
        key = next
    }
    for (const { day, scoped, other } of byDay) {
        const bin = bins.get(startOf(day))
        if (!bin) continue
        bin.scoped += scoped
        bin.other += other
    }
    return [...bins.values()]
}

/** A round axis for hours: its top and steps (at most 5), in hours */
export function hoursAxis(maxMinutes: number): { max: number; ticks: number[] } {
    const hours = Math.max(maxMinutes / 60, 1)
    const power = 10 ** Math.floor(Math.log10(hours / 4))
    const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((s) => s * 4 >= hours) ?? 10 * power
    const count = Math.ceil(hours / step - 1e-9)
    return {
        max: count * step,
        ticks: Array.from({ length: count + 1 }, (_, i) => Math.round(i * step * 100) / 100),
    }
}
