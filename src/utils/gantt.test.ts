import { describe, expect, it } from 'vitest'
import {
    datesAfterDrag,
    dragSpan,
    ganttRange,
    ganttRows,
    isoWeek,
    mondayOf,
    monthCells,
    scheduleProgress,
    spanDays,
    taskSpan,
    weekCells,
    workingDays,
} from './gantt'

describe('taskSpan', () => {
    it('places a task by its dates', () => {
        expect(taskSpan({ startsOn: '2026-07-13', dueOn: '2026-07-17' })).toEqual({
            start: '2026-07-13',
            end: '2026-07-17',
            milestone: false,
        })
        expect(taskSpan({ startsOn: null, dueOn: '2026-07-17' })).toEqual({
            start: '2026-07-17',
            end: '2026-07-17',
            milestone: true,
        })
        expect(taskSpan({ startsOn: '2026-07-13', dueOn: null })?.end).toBe('2026-07-13')
        expect(taskSpan({ startsOn: null, dueOn: null })).toBeNull()
    })
})

describe('weeks', () => {
    it('finds the Monday and the ISO week', () => {
        expect(mondayOf('2026-08-09')).toBe('2026-08-03') // a Sunday
        expect(mondayOf('2026-08-03')).toBe('2026-08-03')
        expect(isoWeek('2026-08-03')).toBe(32)
        expect(isoWeek('2026-01-01')).toBe(1) // a Thursday
        expect(isoWeek('2027-01-01')).toBe(53) // a Friday: still 2026's last week
    })
})

describe('ganttRange and headers', () => {
    const spans = [
        { start: '2026-08-03', end: '2026-08-21', milestone: false },
        { start: '2026-07-13', end: '2026-07-17', milestone: false },
    ]

    it('covers every task and today from a Monday, padded, with a minimum length', () => {
        const range = ganttRange(spans, '2026-07-20', 'week')
        expect(range.start).toBe('2026-07-06')
        expect(range.end >= '2026-08-28').toBe(true)
        expect(range.days).toBeGreaterThanOrEqual(42)
        expect(ganttRange([], '2026-07-20', 'quarter').days).toBe(364)
    })

    it('splits the range into months and whole weeks', () => {
        const range = { start: '2026-07-27', end: '2026-08-09', days: 14 }
        expect(monthCells(range)).toEqual([
            { key: '2026-07', label: 'Jul 2026', offset: 0, length: 5 },
            { key: '2026-08', label: 'Aug 2026', offset: 5, length: 9 },
        ])
        expect(weekCells(range).map((w) => [w.label, w.days, w.offset])).toEqual([
            ['W31', '27–2', 0],
            ['W32', '3–9', 7],
        ])
    })
})

describe('durations', () => {
    it('counts days and working days', () => {
        const span = { start: '2026-08-03', end: '2026-08-16' }
        expect(spanDays(span)).toBe(14)
        expect(workingDays(span)).toBe(10)
    })

    it('says how far through its window a task is', () => {
        const span = { start: '2026-08-03', end: '2026-08-12' }
        expect(scheduleProgress(span, '2026-08-01', false)).toBe(0)
        expect(scheduleProgress(span, '2026-08-07', false)).toBe(0.5)
        expect(scheduleProgress(span, '2026-08-20', false)).toBe(1)
        expect(scheduleProgress(span, '2026-08-01', true)).toBe(1)
    })
})

describe('dragging', () => {
    const bar = { start: '2026-08-03', end: '2026-08-07', milestone: false }

    it('moves a bar, and stretches either end without crossing the other', () => {
        expect(dragSpan(bar, 'move', 3)).toMatchObject({ start: '2026-08-06', end: '2026-08-10' })
        expect(dragSpan(bar, 'start', -2)).toMatchObject({ start: '2026-08-01', end: '2026-08-07' })
        expect(dragSpan(bar, 'start', 9)).toMatchObject({ start: '2026-08-07', end: '2026-08-07' })
        expect(dragSpan(bar, 'end', -9)).toMatchObject({ start: '2026-08-03', end: '2026-08-03' })
        expect(dragSpan({ ...bar, end: bar.start, milestone: true }, 'end', 2)).toMatchObject({
            start: '2026-08-05',
            end: '2026-08-05',
        })
    })

    it('writes back only the dates a task had', () => {
        const moved = { start: '2026-08-06', end: '2026-08-10', milestone: false }
        expect(datesAfterDrag({ startsOn: '2026-08-03', dueOn: '2026-08-07' }, moved)).toEqual({
            startsOn: '2026-08-06',
            dueOn: '2026-08-10',
        })
        expect(datesAfterDrag({ startsOn: null, dueOn: '2026-08-07' }, { ...moved, start: moved.end })).toEqual({
            startsOn: null,
            dueOn: '2026-08-10',
        })
        expect(datesAfterDrag({ startsOn: null, dueOn: null }, moved)).toEqual({
            startsOn: '2026-08-06',
            dueOn: '2026-08-10',
        })
    })
})

describe('ganttRows', () => {
    const task = (
        number: number,
        parent: number | null,
        startsOn: string | null,
        dueOn: string | null,
        status = 'todo',
    ) => ({ id: `t${number}`, number, parentId: parent ? `t${parent}` : null, startsOn, dueOn, status })
    const OPTIONS = { collapsed: new Set<string>(), showDone: true, unscheduledOpen: true }
    const shown = (tasks: ReturnType<typeof task>[], options = {}) =>
        ganttRows(tasks, { ...OPTIONS, ...options }).rows.map((r) => (r.kind === 'task' ? r.task.number : r.label))

    const tasks = [
        task(1, null, '2026-12-14', '2026-12-18'),
        task(2, 1, '2026-12-16', '2026-12-18'),
        task(3, 1, '2026-12-14', '2026-12-15', 'done'),
        task(4, 1, null, null),
        task(5, null, '2026-12-01', '2026-12-04'),
        task(6, null, null, null),
    ]

    it('puts subtasks under their main task, by start, the undated last', () => {
        expect(shown(tasks)).toEqual([5, 1, 3, 2, 4, 'Not scheduled', 6])
        expect(shown(tasks, { unscheduledOpen: false })).toEqual([5, 1, 3, 2, 4, 'Not scheduled'])
    })

    it('folds a main task’s subtasks without changing the days the chart covers', () => {
        const folded = ganttRows(tasks, { ...OPTIONS, collapsed: new Set(['t1', 't5']) })
        expect(folded.rows.map((r) => (r.kind === 'task' ? r.task.number : r.label))).toEqual([
            5,
            1,
            'Not scheduled',
            6,
        ])
        expect(folded.rows[0]).toMatchObject({ subtasks: 0, collapsed: false })
        expect(folded.rows[1]).toMatchObject({ subtasks: 3, collapsed: true })
        expect(folded.spans).toEqual(ganttRows(tasks, OPTIONS).spans)
    })

    it('gives a main task without dates its subtasks’ span, as a summary', () => {
        const { rows } = ganttRows(
            [task(1, null, null, null), task(2, 1, '2026-12-16', null), task(3, 1, null, '2026-12-22')],
            OPTIONS,
        )
        expect(rows[0]).toMatchObject({ summary: true, span: { start: '2026-12-16', end: '2026-12-22' } })
        expect(rows).toHaveLength(3)
    })

    it('hides done work, but not a done main task that still has an open subtask', () => {
        expect(shown(tasks, { showDone: false })).toEqual([5, 1, 2, 4, 'Not scheduled', 6])
        const half = [task(1, null, '2026-12-14', null, 'done'), task(2, 1, null, null), task(3, 1, null, null, 'done')]
        expect(shown(half, { showDone: false })).toEqual([1, 2])
        expect(shown([half[0], half[2]], { showDone: false })).toEqual([])
    })
})
