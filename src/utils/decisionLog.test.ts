import { describe, expect, it } from 'vitest'
import { composeDecisionLogMarkdown, decisionCode } from './decisionLog'

describe('decision log', () => {
    it('codes decisions', () => {
        expect(decisionCode(1)).toBe('D-001')
        expect(decisionCode(1234)).toBe('D-1234')
    })

    it('exports a table in number order with details below', () => {
        const markdown = composeDecisionLogMarkdown(
            'Contoso',
            [
                {
                    number: 2,
                    title: 'Open periods | Jan to Jun',
                    details: '',
                    decidedBy: 'FP&A lead',
                    decidedOn: '2026-12-03',
                    source: 'Review call',
                    status: 'Agreed',
                    buildTag: 'v01',
                    version: 1,
                },
                {
                    number: 1,
                    title: 'Three approval levels',
                    details: 'Replaces two levels.\nApprover 3 is the CFO.',
                    decidedBy: '',
                    decidedOn: null,
                    source: '',
                    status: 'Agreed',
                    buildTag: null,
                    version: 3,
                },
            ],
            '2026-12-08',
        )
        const rows = markdown.split('\n').filter((line) => line.startsWith('| D-'))
        expect(rows).toEqual([
            '| D-001 | Three approval levels | Agreed | — | — | — | — | 3 |',
            '| D-002 | Open periods \\| Jan to Jun | Agreed | FP&A lead | 2026-12-03 | Review call | v01 | 1 |',
        ])
        expect(markdown).toContain('### D-001: Three approval levels\n\nReplaces two levels.\nApprover 3 is the CFO.')
        expect(markdown).not.toContain('### D-002')
    })
})
