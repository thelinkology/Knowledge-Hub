import { describe, expect, it } from 'vitest'
import { buildWorkload, issueStage } from './workload'
import type { WorkItem } from '@/@types/workload/Workload'

const item = (
    code: string,
    stage: WorkItem['stage'],
    assigneeIds: string[],
    dueOn: string | null = null,
): WorkItem => ({
    kind: code.startsWith('T') ? 'task' : 'issue',
    id: code,
    code,
    title: code,
    clientId: 'c',
    clientName: 'Contoso',
    stage,
    statusLabel: stage,
    dueOn,
    assigneeIds,
})

const people = [
    { id: 'z', name: 'Zoe' },
    { id: 'a', name: 'Alp' },
]

describe('buildWorkload', () => {
    it('counts each person’s work, unassigned first, then by name', () => {
        const cards = buildWorkload(
            [
                item('T-001', 'done', ['a']),
                item('T-002', 'todo', ['a', 'z'], '2026-12-01'),
                item('ISS-001', 'in_review', []),
                item('T-003', 'in_progress', ['a'], '2026-12-20'),
            ],
            people,
            '2026-12-11',
        )
        expect(cards.map((c) => c.name)).toEqual(['Unassigned', 'Alp', 'Zoe'])
        const alp = cards[1]
        expect([alp.notDone, alp.done, alp.percentDone]).toEqual([2, 1, 33])
        expect(alp.overdue.map((i) => i.code)).toEqual(['T-002'])
        expect(alp.byStage.in_progress.map((i) => i.code)).toEqual(['T-003'])
        expect(cards[2].notDone).toBe(1)
        expect(cards[0].byStage.in_review.map((i) => i.code)).toEqual(['ISS-001'])
    })

    it('keeps empty cards and gives former team members their own', () => {
        const cards = buildWorkload([item('T-001', 'todo', ['gone'])], people, '2026-12-11')
        expect(cards.map((c) => [c.name, c.notDone])).toEqual([
            ['Alp', 0],
            ['Zoe', 0],
            ['Former team member', 1],
        ])
        expect(cards[0].percentDone).toBe(0)
    })
})

describe('issueStage', () => {
    it('maps issue statuses onto the four stages', () => {
        expect(
            ['open', 'in_progress', 'waiting_on_client', 'resolved', 'closed'].map((s) => issueStage(s as never)),
        ).toEqual(['todo', 'in_progress', 'in_review', 'done', 'done'])
    })
})
