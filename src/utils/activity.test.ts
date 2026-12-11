import { describe, expect, it } from 'vitest'
import { commentExcerpt, groupActivityByDay } from './activity'
import type { ActivityEntry } from '@/@types/activity/Activity'

const entry = (id: string, at: string): ActivityEntry => ({
    id,
    clientId: 'c',
    area: 'task',
    action: 'created',
    subjectId: null,
    subjectLabel: 'T-001',
    details: {},
    actorId: null,
    actorName: 'Ann',
    mentionsMe: false,
    createdAt: new Date(at),
})

describe('groupActivityByDay', () => {
    it('groups newest-first entries by local day with friendly labels', () => {
        const now = new Date(2026, 11, 11, 15, 0)
        const groups = groupActivityByDay(
            [
                entry('1', new Date(2026, 11, 11, 9, 0).toISOString()),
                entry('2', new Date(2026, 11, 11, 8, 0).toISOString()),
                entry('3', new Date(2026, 11, 10, 23, 0).toISOString()),
                entry('4', new Date(2026, 11, 6, 10, 0).toISOString()),
                entry('5', new Date(2025, 2, 4, 10, 0).toISOString()),
            ],
            now,
        )
        expect(groups.map((g) => [g.label, g.entries.map((e) => e.id)])).toEqual([
            ['Today', ['1', '2']],
            ['Yesterday', ['3']],
            ['Sunday, 6 December', ['4']],
            ['Tuesday, 4 March 2025', ['5']],
        ])
    })
})

describe('commentExcerpt', () => {
    it('keeps comments on one line and shortens long ones', () => {
        expect(commentExcerpt('  Line one\n\nline two  ')).toBe('Line one line two')
        expect(commentExcerpt('abcdefghij', 6)).toBe('abcde…')
    })
})
