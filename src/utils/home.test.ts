import { describe, expect, it } from 'vitest'
import { comingUp, sortMyWork, type AgendaDue, type AgendaEvent } from './home'
import type { HomeWorkItem } from '@/@types/reports/Overview'

const work = (code: string, dueOn: string | null, clientName = 'Contoso'): HomeWorkItem => ({
    kind: code.startsWith('T') ? 'task' : 'issue',
    id: code,
    code,
    title: code,
    clientId: clientName,
    clientName,
    statusLabel: 'To do',
    dueOn,
})

const event = (id: string, startsOn: string, more: Partial<AgendaEvent> = {}): AgendaEvent => ({
    id,
    title: id,
    kind: 'meeting',
    clientId: 'c1',
    clientName: 'Contoso',
    startsOn,
    endsOn: startsOn,
    startTime: null,
    endTime: null,
    repeat: 'none',
    repeatUntil: null,
    ...more,
})

const due = (id: string, dueOn: string): AgendaDue => ({
    kind: 'task',
    id,
    code: id,
    title: id,
    clientId: 'c1',
    clientName: 'Contoso',
    dueOn,
})

describe('sortMyWork', () => {
    it('puts the earliest due first and undated work last', () => {
        const sorted = sortMyWork([work('T-3', null), work('T-2', '2026-12-20'), work('ISS-1', '2026-12-01')])
        expect(sorted.map((w) => w.code)).toEqual(['ISS-1', 'T-2', 'T-3'])
    })

    it('keeps a stable order for the same date', () => {
        const sorted = sortMyWork([
            work('T-10', '2026-12-20'),
            work('T-9', '2026-12-20'),
            work('T-1', '2026-12-20', 'Aa'),
        ])
        expect(sorted.map((w) => w.code)).toEqual(['T-1', 'T-9', 'T-10'])
    })
})

describe('comingUp', () => {
    const today = '2026-12-14'

    it('lists the next seven days: all day, then timed, then due dates', () => {
        const items = comingUp(
            [
                event('Standup', '2026-12-15', { startTime: '09:00', endTime: '09:15' }),
                event('Go-live', '2026-12-15'),
                event('Too late', '2026-12-21'),
            ],
            [due('T-1', '2026-12-15'), due('T-2', '2026-12-13'), due('T-3', '2026-12-20')],
            today,
        )
        expect(items.map((i) => i.key)).toEqual(['Go-live:2026-12-15', 'Standup:2026-12-15', 'task:T-1', 'task:T-3'])
    })

    it('shows each occurrence of a repeating event, and one under way on today', () => {
        const items = comingUp(
            [
                event('Weekly', '2026-12-01', { repeat: 'weekly', repeatUntil: '2027-06-01' }),
                event('Workshop', '2026-12-12', { endsOn: '2026-12-15' }),
            ],
            [],
            today,
        )
        expect(items.map((i) => [i.title, i.startsOn])).toEqual([
            ['Workshop', '2026-12-14'],
            ['Weekly', '2026-12-15'],
        ])
    })

    it('stops at the limit', () => {
        const many = Array.from({ length: 20 }, (_, i) => due(`T-${i}`, today))
        expect(comingUp([], many, today, 7, 5)).toHaveLength(5)
    })
})
