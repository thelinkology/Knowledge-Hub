import { describe, expect, it } from 'vitest'
import {
    addDays,
    hiddenPerDay,
    layoutDay,
    layoutWeek,
    monthGrid,
    nextOccurrence,
    occurrences,
    shiftAnchor,
    shortTime,
    viewRange,
    viewTitle,
    weekOf,
    type RepeatingSpan,
} from './calendar'

const span = (id: string, startsOn: string, endsOn = startsOn, times?: [string, string]): RepeatingSpan => ({
    id,
    startsOn,
    endsOn,
    startTime: times?.[0] ?? null,
    endTime: times?.[1] ?? null,
    repeat: 'none',
    repeatUntil: null,
})

describe('days of a view', () => {
    it('lays out a month as whole weeks from Sunday', () => {
        const weeks = monthGrid('2026-12-11')
        expect(weeks).toHaveLength(5)
        expect(weeks[0]).toEqual([
            '2026-11-29',
            '2026-11-30',
            '2026-12-01',
            '2026-12-02',
            '2026-12-03',
            '2026-12-04',
            '2026-12-05',
        ])
        expect(weeks[4][6]).toBe('2027-01-02')
        // May 2027 starts on a Saturday and needs six rows
        expect(monthGrid('2027-05-15')).toHaveLength(6)
        // February 2026 starts on Sunday and ends on Saturday: four rows
        expect(monthGrid('2026-02-10')).toHaveLength(4)
    })

    it('finds the week, the range and the next view', () => {
        expect(weekOf('2026-12-11')).toEqual([
            '2026-12-06',
            '2026-12-07',
            '2026-12-08',
            '2026-12-09',
            '2026-12-10',
            '2026-12-11',
            '2026-12-12',
        ])
        expect(viewRange('week', '2026-12-11')).toEqual({ start: '2026-12-06', end: '2026-12-12' })
        expect(viewRange('month', '2026-12-11')).toEqual({ start: '2026-11-29', end: '2027-01-02' })
        expect(shiftAnchor('month', '2026-12-31', 1)).toBe('2027-01-01')
        expect(shiftAnchor('week', '2026-12-11', -1)).toBe('2026-12-04')
        expect(shiftAnchor('day', '2026-12-31', 1)).toBe('2027-01-01')
        expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    })

    it('names each view', () => {
        expect(viewTitle('month', '2026-12-11')).toBe('December 2026')
        expect(viewTitle('week', '2026-12-11')).toBe('6 – 12 Dec 2026')
        expect(viewTitle('week', '2026-12-31')).toBe('27 Dec 2026 – 2 Jan 2027')
        expect(viewTitle('day', '2026-12-07')).toBe('Monday, 7 December 2026')
    })
})

describe('occurrences', () => {
    it('keeps a one-off event that overlaps the range', () => {
        expect(occurrences(span('a', '2026-12-07', '2026-12-09'), '2026-12-09', '2026-12-20')).toHaveLength(1)
        expect(occurrences(span('a', '2026-12-07'), '2026-12-08', '2026-12-20')).toEqual([])
    })

    it('repeats weekly until the last day, within the range', () => {
        const weekly = { ...span('w', '2026-12-09', '2026-12-09', ['11:00', '12:00']), repeat: 'weekly' as const }
        const found = occurrences({ ...weekly, repeatUntil: '2026-12-23' }, '2026-12-01', '2027-01-31')
        expect(found.map((o) => o.startsOn)).toEqual(['2026-12-09', '2026-12-16', '2026-12-23'])
        expect(found[1].key).toBe('w:2026-12-16')
        const later = occurrences({ ...weekly, repeatUntil: '2027-12-31' }, '2027-06-01', '2027-06-14')
        expect(later.map((o) => o.startsOn)).toEqual(['2027-06-02', '2027-06-09'])
    })

    it('repeats monthly on the same day, skipping months without it', () => {
        const monthly = {
            ...span('m', '2027-01-31'),
            repeat: 'monthly' as const,
            repeatUntil: '2027-06-30',
        }
        expect(occurrences(monthly, '2027-01-01', '2027-06-30').map((o) => o.startsOn)).toEqual([
            '2027-01-31',
            '2027-03-31',
            '2027-05-31',
        ])
    })

    it('keeps a multi-day occurrence that started before the range', () => {
        const weekly = {
            ...span('w', '2026-12-05', '2026-12-07'),
            repeat: 'weekly' as const,
            repeatUntil: '2027-01-31',
        }
        expect(occurrences(weekly, '2026-12-14', '2026-12-14').map((o) => [o.startsOn, o.endsOn])).toEqual([
            ['2026-12-12', '2026-12-14'],
        ])
    })
})

describe('layoutWeek', () => {
    const days = weekOf('2026-12-07')
    const occ = (s: RepeatingSpan) => occurrences(s, days[0], days[6])

    it('keeps a multi-day bar on one lane and stacks the rest under it', () => {
        const segments = layoutWeek(
            [
                ...occ(span('repeat', '2026-12-09', '2026-12-09', ['11:00', '12:00'])),
                ...occ(span('long', '2026-12-07', '2026-12-09')),
                ...occ(span('fri', '2026-12-11')),
            ],
            days,
        )
        const byId = Object.fromEntries(segments.map((s) => [s.occurrence.item.id, s]))
        expect(byId.long).toMatchObject({ startCol: 1, span: 3, lane: 0 })
        expect(byId.repeat).toMatchObject({ startCol: 3, span: 1, lane: 1 })
        expect(byId.fri).toMatchObject({ startCol: 5, lane: 0 })
    })

    it('squares off bars that continue into the next or previous week', () => {
        const [segment] = layoutWeek(occ(span('x', '2026-12-03', '2026-12-15')), days)
        expect(segment).toMatchObject({ startCol: 0, span: 7, continuesBefore: true, continuesAfter: true })
    })

    it('counts the bars past the lanes shown', () => {
        const segments = layoutWeek(
            ['a', 'b', 'c', 'd'].flatMap((id) => occ(span(id, '2026-12-08'))),
            days,
        )
        expect(hiddenPerDay(segments, 3)).toEqual([0, 0, 1, 0, 0, 0, 0])
    })
})

describe('layoutDay', () => {
    it('places overlapping events side by side and the rest full width', () => {
        const day = '2026-12-18'
        const blocks = layoutDay(
            [
                span('a', day, day, ['05:30', '06:30']),
                span('b', day, day, ['07:00', '09:00']),
                span('c', day, day, ['08:00', '10:00']),
                span('d', day, day, ['09:30', '10:30']),
                span('e', day, day, ['12:30', '12:40']),
            ].flatMap((s) => occurrences(s, day, day)),
        )
        const byId = Object.fromEntries(blocks.map((b) => [b.occurrence.item.id, b]))
        expect(byId.a).toMatchObject({ column: 0, columns: 1 })
        expect(byId.b).toMatchObject({ column: 0, columns: 2 })
        expect(byId.c).toMatchObject({ column: 1, columns: 2 })
        // b has ended by 9:30, so d takes its column
        expect(byId.d).toMatchObject({ column: 0, columns: 2 })
        // Short events still get room to read
        expect(byId.e).toMatchObject({ startMin: 750, endMin: 780, columns: 1 })
    })
})

describe('shortTime', () => {
    it('writes times the short way', () => {
        expect(shortTime('11:00')).toBe('11a')
        expect(shortTime('05:30')).toBe('5:30a')
        expect(shortTime('12:30')).toBe('12:30p')
        expect(shortTime('00:00')).toBe('12a')
        expect(shortTime('15:00')).toBe('3p')
    })
})

describe('next occurrence', () => {
    const today = '2026-12-11'

    it('picks the first event starting today or later, all day before timed on the same day', () => {
        const items = [
            span('past', '2026-12-01'),
            span('later', '2026-12-20'),
            span('timed', '2026-12-14', '2026-12-14', ['09:00', '10:00']),
            span('allday', '2026-12-14'),
        ]
        expect(nextOccurrence(items, today)?.item.id).toBe('allday')
        expect(nextOccurrence([span('today', today)], today)?.startsOn).toBe(today)
    })

    it('skips one already under way and finds a repeat’s next date', () => {
        const ongoing = span('ongoing', '2026-12-10', '2026-12-12')
        const weekly: RepeatingSpan = { ...span('weekly', '2026-11-02'), repeat: 'weekly', repeatUntil: '2027-03-01' }
        const next = nextOccurrence([ongoing, weekly], today)
        expect(next?.item.id).toBe('weekly')
        expect(next?.startsOn).toBe('2026-12-14')
    })

    it('is null when nothing is left', () => {
        const ended: RepeatingSpan = { ...span('ended', '2026-10-01'), repeat: 'monthly', repeatUntil: '2026-12-10' }
        expect(nextOccurrence([ended, span('past', '2026-12-01')], today)).toBeNull()
        expect(nextOccurrence([], today)).toBeNull()
    })
})
