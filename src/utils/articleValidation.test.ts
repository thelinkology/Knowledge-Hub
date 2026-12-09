import { describe, expect, it } from 'vitest'
import { getPublishIssues, splitByPublishReadiness } from './articleValidation'

const complete = {
    id: 'a',
    title: 'Approval levels',
    summary: 'How the three approval levels work.',
    body: 'Planners submit, controllers review and the FP&A lead gives the final approval for the budget.',
}

describe('splitByPublishReadiness', () => {
    it('keeps complete articles ready and the rest with the first issue', () => {
        const noSummary = { ...complete, id: 'b', summary: ' ' }
        const short = { ...complete, id: 'c', body: 'Too short.' }
        const { ready, notReady } = splitByPublishReadiness([complete, noSummary, short])
        expect(ready.map((a) => a.id)).toEqual(['a'])
        expect(notReady.map((n) => n.item.id)).toEqual(['b', 'c'])
        expect(notReady[0].reason).toBe(getPublishIssues(noSummary)[0].message)
        expect(notReady[1].reason).toBe('Write the content (at least a few sentences).')
    })

    it('refuses images without alt text', () => {
        const image = { ...complete, body: `${complete.body}\n\n![](https://example.com/a.png)` }
        const { ready, notReady } = splitByPublishReadiness([image])
        expect(ready).toEqual([])
        expect(notReady[0].reason).toBe('Describe every image (alt text).')
    })

    it('handles an empty list', () => {
        expect(splitByPublishReadiness([])).toEqual({ ready: [], notReady: [] })
    })
})
