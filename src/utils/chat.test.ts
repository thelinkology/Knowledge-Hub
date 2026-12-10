import { describe, expect, it } from 'vitest'
import {
    addUsage,
    answerTextOf,
    chatTitleOf,
    emptyUsage,
    mergeSources,
    readNdjson,
    truncateForModel,
    withoutDeclinedAttempt,
} from './chat'

describe('chatTitleOf', () => {
    it('uses the first non-empty line, whitespace collapsed', () => {
        expect(chatTitleOf('\n  What   decisions are open for Contoso?\nMore detail')).toBe(
            'What decisions are open for Contoso?',
        )
    })

    it('shortens long questions at a word', () => {
        const title = chatTitleOf(
            'Summarise where the latest build stands for every client we have, including open decisions and tasks',
        )
        expect(title.length).toBeLessThanOrEqual(61)
        expect(title.endsWith('…')).toBe(true)
        expect(title).not.toMatch(/\s…$/)
    })

    it('falls back for an empty question', () => {
        expect(chatTitleOf('   ')).toBe('New chat')
    })
})

describe('truncateForModel', () => {
    it('leaves short text alone and says how much was cut', () => {
        expect(truncateForModel('short', 10)).toBe('short')
        const cut = truncateForModel('a'.repeat(25), 10)
        expect(cut.startsWith('a'.repeat(10))).toBe(true)
        expect(cut).toContain('15 more characters')
    })
})

describe('withoutDeclinedAttempt', () => {
    it('returns content without a fallback block unchanged', () => {
        const content = [{ type: 'thinking' }, { type: 'text', text: 'Hi' }, { type: 'tool_use' }]
        expect(withoutDeclinedAttempt(content)).toBe(content)
    })

    it('keeps only text before the last fallback block, and everything after it', () => {
        const content = [
            { type: 'thinking', id: 1 },
            { type: 'text', id: 2 },
            { type: 'tool_use', id: 3 },
            { type: 'fallback', id: 4 },
            { type: 'thinking', id: 5 },
            { type: 'tool_use', id: 6 },
        ]
        expect(withoutDeclinedAttempt(content).map((b) => b.id)).toEqual([2, 4, 5, 6])
    })
})

describe('answerTextOf', () => {
    it('joins the text of each response, skipping other blocks and empty responses', () => {
        expect(
            answerTextOf([
                [{ type: 'thinking' }, { type: 'text', text: 'Let me look. ' }, { type: 'tool_use' }],
                [{ type: 'tool_use' }],
                [
                    { type: 'text', text: 'Contoso has ' },
                    { type: 'text', text: '3 open decisions.' },
                ],
            ]),
        ).toBe('Let me look.\n\nContoso has 3 open decisions.')
    })
})

describe('mergeSources', () => {
    it('keeps the first of each page, in order', () => {
        const a = { type: 'article' as const, title: 'A', path: '/a' }
        const b = { type: 'client' as const, title: 'B', path: '/b' }
        expect(mergeSources([a], [b, { ...a, title: 'A again' }])).toEqual([a, b])
    })
})

describe('readNdjson', () => {
    it('parses complete lines and keeps the unfinished tail', () => {
        expect(readNdjson('{"a":1}\n\n{"b":2}\n{"c"')).toEqual({ values: [{ a: 1 }, { b: 2 }], rest: '{"c"' })
        expect(readNdjson('')).toEqual({ values: [], rest: '' })
    })

    it('throws on a line that is not JSON', () => {
        expect(() => readNdjson('oops\n')).toThrow()
    })
})

describe('addUsage', () => {
    it('sums the calls of a turn', () => {
        const total = addUsage(addUsage(emptyUsage('claude-opus-5-5'), { input_tokens: 10, output_tokens: 5 }), {
            input_tokens: 2,
            output_tokens: 3,
            cache_read_input_tokens: 100,
            cache_creation_input_tokens: 7,
        })
        expect(total).toEqual({
            model: 'claude-opus-5-5',
            calls: 2,
            inputTokens: 12,
            outputTokens: 8,
            cacheReadTokens: 100,
            cacheWriteTokens: 7,
        })
    })
})
