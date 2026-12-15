import { describe, expect, it } from 'vitest'
import { timeExportName, timeSheets } from './timeExport'
import type { TimeEntry, TimeReport } from '@/@types/time/TimeEntry'

const task = { id: 't', code: 'T-001', title: 'Phase 1', clientId: 'c', clientName: 'Contoso' }
const entry: TimeEntry = {
    id: 'e',
    task,
    personId: 'p',
    personName: 'Ann',
    spentOn: '2026-12-14',
    minutes: 450,
    note: 'Mapping',
    scoped: false,
    approval: 'approved',
    updatedAt: new Date(0),
}
const report: TimeReport = {
    scopedMinutes: 600,
    otherMinutes: 450,
    entries: 2,
    byDay: [],
    byClient: [{ id: 'c', name: 'Contoso', scoped: 600, other: 450 }],
    byTask: [{ ...task, status: 'in_progress', scoped: 600, other: 450 }],
    byPerson: [{ id: 'p', name: 'Ann', scoped: 600, other: 450 }],
}

describe('timeSheets', () => {
    const [clients, tasks, people, entries] = timeSheets(
        report,
        [
            { clientId: 'c', clientName: 'Contoso', bucketMinutes: 6000, scopedMinutes: 1500, otherMinutes: 450 },
            { clientId: 'd', clientName: 'Internal', bucketMinutes: 0, scopedMinutes: 120, otherMinutes: 0 },
        ],
        [entry],
    )

    it('puts the period beside what is left of each bucket, blank without one', () => {
        expect(clients.rows).toEqual([
            ['Contoso', 10, 7.5, 17.5, 100, 25, 75, 0.25],
            ['Internal', 0, 0, 0, null, 2, null, null],
        ])
    })

    it('lists tasks, people and every entry, a value per column', () => {
        expect(tasks.rows).toEqual([['Contoso', 'T-001', 'Phase 1', 'In progress', 10, 7.5, 17.5]])
        expect(people.rows).toEqual([['Ann', 10, 7.5, 17.5]])
        expect(entries.rows).toEqual([
            ['2026-12-14', 'Contoso', 'T-001', 'Phase 1', 'Ann', 'Mapping', 'No', 'Approved', 7.5],
        ])
        for (const sheet of [clients, tasks, people, entries])
            for (const row of sheet.rows) expect(row).toHaveLength(sheet.columns.length)
    })
})

describe('timeExportName', () => {
    it('says whose hours and when', () => {
        expect(timeExportName({ from: '2026-12-01', to: '2026-12-31' }, 'Yancey Bros.', 'xlsx')).toBe(
            'hours-yancey-bros-2026-12-01-to-2026-12-31.xlsx',
        )
        expect(timeExportName({}, null, 'csv')).toBe('hours-all-clients-all-time.csv')
        expect(timeExportName({ from: '2026-12-01' }, '日本', 'csv')).toMatch(/^hours-.+-from-2026-12-01\.csv$/)
    })
})
