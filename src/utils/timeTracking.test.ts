import { describe, expect, it } from 'vitest'
import {
    bucketState,
    byAttention,
    entriesByDay,
    formatElapsed,
    formatHours,
    hoursAxis,
    hoursBins,
    hoursLabel,
    parseHours,
    periodRange,
    placeEntry,
    timesheetRows,
    weekDays,
    weekRange,
    weekTitle,
} from './timeTracking'
import type { TimeEntry, TimeTask } from '@/@types/time/TimeEntry'

const task = (id: string, clientName: string, code: string): TimeTask => ({
    id,
    code,
    title: `Task ${id}`,
    clientId: clientName,
    clientName,
})
const entry = (id: string, of: TimeTask, spentOn: string, minutes: number): TimeEntry => ({
    id,
    task: of,
    personId: 'p',
    personName: 'Ann',
    spentOn,
    minutes,
    note: '',
    scoped: true,
    approval: null,
    updatedAt: new Date(0),
})

describe('hours as text', () => {
    it.each([
        ['7', 420],
        ['7.5', 450],
        ['7,5', 450],
        ['.25', 15],
        ['1,5h', 90],
        ['7:30', 450],
        ['0:05', 5],
        ['7h', 420],
        ['7h 30m', 450],
        ['7h30m', 450],
        ['45m', 45],
        ['1.5 hours', 90],
        ['24', 1440],
        ['  ', 0],
        ['0', 0],
    ])('reads %j as %i minutes', (text, minutes) => expect(parseHours(text)).toBe(minutes))

    it.each(['abc', '7:75', '-1', '24.5', '1:2:3', '7 8', '.', 'h'])('refuses %j', (text) =>
        expect(parseHours(text)).toBeNull(),
    )

    it('takes more than a day where asked to (a bucket)', () => expect(parseHours('120', 6_000_000)).toBe(7200))

    it('writes them', () => {
        expect([formatHours(450), formatHours(5), formatHours(6000)]).toEqual(['7:30', '0:05', '100:00'])
        expect([hoursLabel(450), hoursLabel(100), hoursLabel(90000)]).toEqual(['7.5 h', '1.67 h', '1,500 h'])
        expect([formatElapsed(5025), formatElapsed(-3)]).toEqual(['1:23:45', '0:00:00'])
    })
})

describe('the week', () => {
    it('is named and runs Monday to Sunday', () => {
        expect(weekDays('2026-12-14')[6]).toBe('2026-12-20')
        expect(weekTitle('2026-12-14', '2026-12-20')).toBe('This week')
        expect(weekTitle('2026-12-07', '2026-12-15')).toBe('Last week')
        expect(weekRange('2026-12-07')).toBe('7 – 13 Dec 2026')
        expect(weekTitle('2026-11-30', '2026-12-15')).toBe('30 Nov – 6 Dec 2026')
        expect(weekTitle('2026-11-16', '2026-12-15')).toBe('16 – 22 Nov 2026')
        expect(weekTitle('2025-12-29', '2026-12-15')).toBe('29 Dec 2025 – 4 Jan 2026')
    })

    it('has a row per task, by client, and per task added without hours', () => {
        const a2 = task('a2', 'Adco', 'T-002')
        const a10 = task('a10', 'Adco', 'T-010')
        const y = task('y', 'Yancey', 'T-001')
        const rows = timesheetRows(
            [entry('1', y, '2026-12-14', 60), entry('2', y, '2026-12-14', 30), entry('3', a10, '2026-12-15', 240)],
            [y, a2],
        )
        expect(rows.map((r) => [r.task.id, r.total])).toEqual([
            ['a2', 0],
            ['a10', 240],
            ['y', 90],
        ])
        expect(rows[2].cells['2026-12-14'].map((e) => e.id)).toEqual(['1', '2'])
        expect(rows[2].cells['2026-12-15']).toBeUndefined()
    })

    it('lists entries by day, the latest first', () => {
        const y = task('y', 'Yancey', 'T-001')
        const days = entriesByDay([
            entry('1', y, '2026-12-14', 60),
            entry('2', y, '2026-12-15', 30),
            entry('3', y, '2026-12-14', 5),
        ])
        expect(days.map((d) => [d.day, d.total, d.entries.length])).toEqual([
            ['2026-12-15', 30, 1],
            ['2026-12-14', 65, 2],
        ])
    })
})

describe('bucketState', () => {
    it('says what is left and when it runs low or over', () => {
        expect(bucketState({ bucketMinutes: 0, scopedMinutes: 600 }).state).toBe('none')
        expect(bucketState({ bucketMinutes: 6000, scopedMinutes: 1500 })).toEqual({
            remaining: 4500,
            used: 0.25,
            state: 'ok',
        })
        expect(bucketState({ bucketMinutes: 6000, scopedMinutes: 4800 }).state).toBe('low')
        expect(bucketState({ bucketMinutes: 6000, scopedMinutes: 6000 })).toMatchObject({ remaining: 0, state: 'low' })
        expect(bucketState({ bucketMinutes: 6000, scopedMinutes: 6300 })).toMatchObject({
            remaining: -300,
            state: 'over',
        })
    })
})

describe('reports', () => {
    it('cover whole weeks, months, quarters and years', () => {
        const today = '2026-12-15'
        expect(periodRange('this-week', today)).toEqual({ from: '2026-12-14', to: '2026-12-20' })
        expect(periodRange('last-week', today)).toEqual({ from: '2026-12-07', to: '2026-12-13' })
        expect(periodRange('this-month', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
        expect(periodRange('last-month', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
        expect(periodRange('last-month', '2027-01-10')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
        expect(periodRange('this-quarter', today)).toEqual({ from: '2026-10-01', to: '2026-12-31' })
        expect(periodRange('this-year', today)).toEqual({ from: '2026-01-01', to: '2026-12-31' })
        expect(periodRange('all', today)).toEqual({})
    })

    it('draw a bar per day, week or month, empty ones included, and lose no hours', () => {
        const byDay = [
            { day: '2026-12-01', scoped: 60, other: 0 },
            { day: '2026-12-02', scoped: 30, other: 15 },
            { day: '2026-12-31', scoped: 120, other: 0 },
        ]
        const sum = (bins: { scoped: number; other: number }[]) => bins.reduce((n, b) => n + b.scoped + b.other, 0)
        const daily = hoursBins(byDay, { from: '2026-12-01', to: '2026-12-31' })
        expect(daily).toHaveLength(31)
        expect(daily[1]).toMatchObject({ label: '2 Dec', title: 'Wed 2 Dec 2026', scoped: 30, other: 15 })
        const weekly = hoursBins(byDay, { from: '2026-10-01', to: '2026-12-31' })
        expect(weekly[0].key).toBe('2026-09-28')
        expect(weekly).toHaveLength(14)
        const monthly = hoursBins(byDay, { from: '2026-01-01', to: '2026-12-31' })
        expect(monthly.map((b) => b.label)).toHaveLength(12)
        expect(monthly[11]).toMatchObject({ label: 'Dec', title: 'December 2026', scoped: 210, other: 15 })
        for (const bins of [daily, weekly, monthly]) expect(sum(bins)).toBe(225)
    })

    it('take an open end from the hours themselves', () => {
        const byDay = [
            { day: '2026-12-14', scoped: 60, other: 0 },
            { day: '2026-12-16', scoped: 60, other: 0 },
        ]
        expect(hoursBins(byDay, {}).map((b) => b.label)).toEqual(['Mon 14', 'Tue 15', 'Wed 16'])
        expect(hoursBins([], {})).toEqual([])
    })

    it('use a round axis that holds the tallest bar', () => {
        expect(hoursAxis(0)).toEqual({ max: 1, ticks: [0, 0.25, 0.5, 0.75, 1] })
        expect(hoursAxis(8 * 60)).toEqual({ max: 8, ticks: [0, 2, 4, 6, 8] })
        expect(hoursAxis(38 * 60)).toEqual({ max: 40, ticks: [0, 10, 20, 30, 40] })
        for (const hours of [1.5, 3, 7, 11, 26, 99, 101, 640, 2500]) {
            const { max, ticks } = hoursAxis(hours * 60)
            expect(max).toBeGreaterThanOrEqual(hours)
            expect(ticks.length).toBeLessThanOrEqual(5)
            expect(ticks.at(-1)).toBeCloseTo(max)
        }
    })
})

describe('placeEntry', () => {
    const entry = (id: string, spentOn: string, minutes = 60) =>
        ({ id, spentOn, minutes, task: { id: 't' } }) as unknown as TimeEntry
    const week = {
        start: '2026-12-14',
        entries: [entry('a', '2026-12-14'), entry('b', '2026-12-15')],
        timesheet: null,
    }
    const ids = (w: { entries: TimeEntry[] }) => w.entries.map((e) => e.id)

    it('adds a new entry and replaces a changed one', () => {
        expect(ids(placeEntry(week, entry('c', '2026-12-20')))).toEqual(['a', 'b', 'c'])
        const changed = placeEntry(week, entry('a', '2026-12-16', 90))
        expect(ids(changed)).toEqual(['a', 'b'])
        expect(changed.entries[0].minutes).toBe(90)
    })
    it('drops an entry moved to another week, and ignores one that was never here', () => {
        expect(ids(placeEntry(week, entry('a', '2026-12-21')))).toEqual(['b'])
        expect(placeEntry(week, entry('z', '2026-12-13'))).toBe(week)
    })
})

describe('byAttention', () => {
    it('puts buckets that are over or low first and clients without one last', () => {
        const client = (clientName: string, bucketMinutes: number, scopedMinutes: number) => ({
            clientId: clientName,
            clientName,
            bucketMinutes,
            scopedMinutes,
            otherMinutes: 0,
        })
        const list = [client('None', 0, 50), client('Ok', 100, 20), client('Low', 100, 85), client('Over', 100, 120)]
        expect(list.sort(byAttention).map((c) => c.clientName)).toEqual(['Over', 'Low', 'Ok', 'None'])
    })
})

describe('parseHours with thousands', () => {
    it('reads 1,000 as a thousand hours, not one', () => {
        expect(parseHours('1,000', 6_000_000)).toBe(60_000)
        expect(parseHours('1,250.5', 6_000_000)).toBe(75_030)
        expect(parseHours('1,000')).toBeNull()
    })
})
