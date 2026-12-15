import dayjs from 'dayjs'
import { addDays, daysBetween } from '@/utils/calendar'

/*
 * The task board's Gantt view: where a task sits on the timeline, the days the chart shows, its month and week
 * headers, and what a drag does to a task's dates. Days are YYYY-MM-DD keys; weeks start on Monday (ISO weeks).
 */

export type GanttZoom = 'week' | 'month' | 'quarter'

/** Pixels per day at each zoom */
export const GANTT_DAY_WIDTH: Record<GanttZoom, number> = { week: 44, month: 18, quarter: 6 }

/** Days of breathing room before the first and after the last task */
const PADDING: Record<GanttZoom, number> = { week: 7, month: 14, quarter: 28 }
/** The shortest timeline, so a few tasks still fill the screen */
const MIN_DAYS: Record<GanttZoom, number> = { week: 42, month: 120, quarter: 364 }

export interface GanttSpan {
    /** First day (inclusive) */
    start: string
    /** Last day (inclusive) */
    end: string
    /** Only a due date: drawn as a diamond on that day */
    milestone: boolean
}

interface Dated {
    startsOn: string | null
    dueOn: string | null
}

/** Start → due; only a due date is a milestone; only a start is a one-day bar; neither is not scheduled */
export function taskSpan({ startsOn, dueOn }: Dated): GanttSpan | null {
    if (startsOn && dueOn) return { start: startsOn, end: dueOn < startsOn ? startsOn : dueOn, milestone: false }
    if (dueOn) return { start: dueOn, end: dueOn, milestone: true }
    if (startsOn) return { start: startsOn, end: startsOn, milestone: false }
    return null
}

/** From the first start to the last end (null for no spans) */
export function hullSpan(spans: readonly GanttSpan[]): GanttSpan | null {
    if (!spans.length) return null
    return {
        start: spans.reduce((min, s) => (s.start < min ? s.start : min), spans[0].start),
        end: spans.reduce((max, s) => (s.end > max ? s.end : max), spans[0].end),
        milestone: false,
    }
}

interface GanttTask extends Dated {
    id: string
    number: number
    parentId: string | null
    status: string
}

export interface GanttTaskRow<T> {
    kind: 'task'
    task: T
    /** null = not scheduled */
    span: GanttSpan | null
    /** The span is its subtasks' (the main task has no dates itself): shown as a summary, not draggable */
    summary: boolean
    /** A main task's subtasks on the chart (0 for a subtask) */
    subtasks: number
    /** Its subtasks are folded away */
    collapsed: boolean
}

export interface GanttSectionRow {
    kind: 'section'
    label: string
    count: number
}

export type GanttRow<T> = GanttTaskRow<T> | GanttSectionRow

/**
 * The chart's rows, top to bottom: scheduled main tasks by start, each followed by its subtasks (unless it is in
 * `collapsed`), then "Not scheduled". A main task without dates takes its subtasks' span as a summary. `spans` is
 * every span on the chart, folded rows included, so folding one doesn't move the timeline.
 */
export function ganttRows<T extends GanttTask>(
    tasks: readonly T[],
    {
        collapsed,
        showDone,
        unscheduledOpen,
    }: { collapsed: ReadonlySet<string>; showDone: boolean; unscheduledOpen: boolean },
): { rows: GanttRow<T>[]; spans: GanttSpan[] } {
    const isOpen = (task: T) => showDone || task.status !== 'done'
    const children = new Map<string, T[]>()
    for (const task of tasks) {
        if (task.parentId && isOpen(task)) children.set(task.parentId, [...(children.get(task.parentId) ?? []), task])
    }
    const row = (task: T): GanttTaskRow<T> => ({
        kind: 'task',
        task,
        span: taskSpan(task),
        summary: false,
        subtasks: 0,
        collapsed: false,
    })
    const byStart = (a: GanttTaskRow<T>, b: GanttTaskRow<T>) => {
        // Unscheduled rows go last
        if (!a.span || !b.span) return Number(!a.span) - Number(!b.span) || a.task.number - b.task.number
        return (
            a.span.start.localeCompare(b.span.start) ||
            a.span.end.localeCompare(b.span.end) ||
            a.task.number - b.task.number
        )
    }
    const groups = tasks
        // A done main task stays while one of its subtasks is still open: that work isn't finished
        .filter((task) => !task.parentId && (isOpen(task) || children.has(task.id)))
        .map((task) => {
            const subtasks = (children.get(task.id) ?? []).map(row).sort(byStart)
            const main = row(task)
            const rolledUp = main.span ? null : hullSpan(subtasks.flatMap((s) => (s.span ? [s.span] : [])))
            return {
                main: {
                    ...main,
                    span: main.span ?? rolledUp,
                    summary: !!rolledUp,
                    subtasks: subtasks.length,
                    collapsed: subtasks.length > 0 && collapsed.has(task.id),
                },
                subtasks,
            }
        })
        .sort((a, b) => byStart(a.main, b.main))
    const flat = (list: typeof groups) => list.flatMap((g) => [g.main, ...(g.main.collapsed ? [] : g.subtasks)])
    const scheduled = groups.filter((g) => g.main.span)
    const unscheduled = groups.filter((g) => !g.main.span)
    const rows: GanttRow<T>[] = flat(scheduled)
    if (unscheduled.length) {
        rows.push({ kind: 'section', label: 'Not scheduled', count: unscheduled.length })
        if (unscheduledOpen) rows.push(...flat(unscheduled))
    }
    const spans = groups.flatMap((g) => [g.main, ...g.subtasks]).flatMap((r) => (r.span ? [r.span] : []))
    return { rows, spans }
}

/** The Monday of the day's week */
export const mondayOf = (day: string) => addDays(day, -((dayjs(day).day() + 6) % 7))

/** ISO week number (week 1 holds the year's first Thursday) */
export function isoWeek(day: string): number {
    const thursday = addDays(mondayOf(day), 3)
    const yearStart = `${thursday.slice(0, 4)}-01-01`
    return Math.floor(daysBetween(yearStart, thursday) / 7) + 1
}

export interface GanttRange {
    /** Always a Monday */
    start: string
    end: string
    days: number
}

/** The days the chart shows: every task and today, padded, from a Monday, and at least the zoom's minimum */
export function ganttRange(spans: readonly GanttSpan[], today: string, zoom: GanttZoom): GanttRange {
    let first = today
    let last = today
    for (const span of spans) {
        if (span.start < first) first = span.start
        if (span.end > last) last = span.end
    }
    const start = mondayOf(addDays(first, -PADDING[zoom]))
    const days = Math.max(daysBetween(start, addDays(last, PADDING[zoom])) + 1, MIN_DAYS[zoom])
    return { start, end: addDays(start, days - 1), days }
}

export interface GanttHeaderCell {
    key: string
    label: string
    /** Days from the range's start */
    offset: number
    /** Days it covers inside the range */
    length: number
}

/** One cell per month the range touches ("Aug 2026"), clipped to the range */
export function monthCells(range: GanttRange): GanttHeaderCell[] {
    const cells: GanttHeaderCell[] = []
    let day = range.start
    while (day <= range.end) {
        const monthEnd = dayjs(day).endOf('month').format('YYYY-MM-DD')
        const last = monthEnd < range.end ? monthEnd : range.end
        cells.push({
            key: day.slice(0, 7),
            label: dayjs(day).format('MMM YYYY'),
            offset: daysBetween(range.start, day),
            length: daysBetween(day, last) + 1,
        })
        day = addDays(last, 1)
    }
    return cells
}

/** One cell per week ("W31" and its days, "3–9"); the range starts on a Monday, so weeks are whole */
export function weekCells(range: GanttRange): (GanttHeaderCell & { days: string })[] {
    const cells: (GanttHeaderCell & { days: string })[] = []
    for (let offset = 0; offset < range.days; offset += 7) {
        const monday = addDays(range.start, offset)
        const sunday = addDays(monday, 6)
        cells.push({
            key: monday,
            label: `W${isoWeek(monday)}`,
            days: `${dayjs(monday).date()}–${dayjs(sunday).date()}`,
            offset,
            length: Math.min(7, range.days - offset),
        })
    }
    return cells
}

/** Days in a span, both ends counted */
export const spanDays = (span: Pick<GanttSpan, 'start' | 'end'>) => daysBetween(span.start, span.end) + 1

/** Monday to Friday in a span, both ends counted */
export function workingDays(span: Pick<GanttSpan, 'start' | 'end'>): number {
    let count = 0
    for (let day = span.start; day <= span.end; day = addDays(day, 1)) {
        const weekday = dayjs(day).day()
        if (weekday !== 0 && weekday !== 6) count++
    }
    return count
}

/** Dragging the bar moves it; dragging an end stretches or shrinks it (never past the other end) */
export type GanttDragMode = 'move' | 'start' | 'end'

export function dragSpan(span: GanttSpan, mode: GanttDragMode, delta: number): GanttSpan {
    if (mode === 'move' || span.milestone) {
        return { ...span, start: addDays(span.start, delta), end: addDays(span.end, delta) }
    }
    if (mode === 'start') {
        const start = addDays(span.start, delta)
        return { ...span, start: start > span.end ? span.end : start }
    }
    const end = addDays(span.end, delta)
    return { ...span, end: end < span.start ? span.start : end }
}

/** The task's new dates after a drag: only the dates it had are set (a milestone keeps no start) */
export function datesAfterDrag(task: Dated, span: GanttSpan): Dated {
    if (task.startsOn && task.dueOn) return { startsOn: span.start, dueOn: span.end }
    if (task.dueOn) return { startsOn: null, dueOn: span.end }
    if (task.startsOn) {
        // A start-only task stretched into a range gains a due date
        return span.end === span.start
            ? { startsOn: span.start, dueOn: null }
            : { startsOn: span.start, dueOn: span.end }
    }
    return { startsOn: span.start, dueOn: span.end }
}

/**
 * How far through its window a task is today: 0 before it starts, 1 on or after its last day. Done tasks are 1.
 */
export function scheduleProgress(span: Pick<GanttSpan, 'start' | 'end'>, today: string, done: boolean): number {
    if (done || today > span.end) return 1
    if (today < span.start) return 0
    return (daysBetween(span.start, today) + 1) / spanDays(span)
}
