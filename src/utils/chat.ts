import type { ChatSource } from '@/@types/chat/Chat'

/*
 * Chat rules shared by the server (the agent loop) and the browser (reading the answer stream). Pure, so they
 * are unit-tested.
 */

const TITLE_LENGTH = 60

/** A conversation's title from its first question: the first line, shortened at a word */
export function chatTitleOf(question: string): string {
    const line =
        question
            .split(/\r?\n/)
            .map((l) => l.replace(/\s+/g, ' ').trim())
            .find(Boolean) ?? ''
    if (!line) return 'New chat'
    if (line.length <= TITLE_LENGTH) return line
    const cut = line.slice(0, TITLE_LENGTH)
    const space = cut.lastIndexOf(' ')
    return `${(space > TITLE_LENGTH / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, '')}…`
}

/** Text for Claude, cut to `max` characters with a note saying how much is left out */
export function truncateForModel(text: string, max: number): string {
    if (text.length <= max) return text
    return `${text.slice(0, max)}\n\n[Cut here: ${text.length - max} more characters not shown. Ask for a narrower search or a specific part if you need the rest.]`
}

interface Block {
    type: string
}

/**
 * After a mid-answer fallback (the requested model declined part-way and another model continued), the
 * blocks before the last `fallback` block belong to the declined attempt: only its text, and the fallback
 * block itself, may be sent back (thinking and tool calls from before the switch are left out, and those tool
 * calls are never run). Content without a fallback block is returned unchanged.
 */
export function withoutDeclinedAttempt<T extends Block>(content: T[]): T[] {
    let boundary = -1
    content.forEach((block, i) => {
        if (block.type === 'fallback') boundary = i
    })
    if (boundary < 0) return content
    return content.filter((block, i) => i >= boundary || block.type === 'text')
}

/** The answer the person sees: the text blocks of every model response in the turn, in order */
export function answerTextOf(responses: (Block & { text?: string })[][]): string {
    return responses
        .map((content) =>
            content
                .filter((b) => b.type === 'text')
                .map((b) => b.text ?? '')
                .join(''),
        )
        .map((text) => text.trim())
        .filter(Boolean)
        .join('\n\n')
}

/** Sources in the order first read, once each (by page) */
export function mergeSources(current: ChatSource[], added: ChatSource[]): ChatSource[] {
    const seen = new Set(current.map((s) => s.path))
    const merged = [...current]
    for (const source of added) {
        if (seen.has(source.path)) continue
        seen.add(source.path)
        merged.push(source)
    }
    return merged
}

/**
 * Splits newline-delimited JSON as it arrives: the complete lines parsed, and the unfinished tail to keep for
 * the next chunk. Blank lines are skipped; a line that isn't JSON is an error (the stream is broken).
 */
export function readNdjson(buffer: string): { values: unknown[]; rest: string } {
    const lines = buffer.split('\n')
    const rest = lines.pop() ?? ''
    const values = lines.filter((line) => line.trim()).map((line) => JSON.parse(line) as unknown)
    return { values, rest }
}

/** Tokens used by a turn, summed over its model calls */
export interface ChatUsage {
    model: string
    calls: number
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number
    cacheWriteTokens: number
}

export const emptyUsage = (model: string): ChatUsage => ({
    model,
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
})

export function addUsage(
    total: ChatUsage,
    usage: {
        input_tokens: number
        output_tokens: number
        cache_read_input_tokens?: number | null
        cache_creation_input_tokens?: number | null
    },
): ChatUsage {
    return {
        ...total,
        calls: total.calls + 1,
        inputTokens: total.inputTokens + usage.input_tokens,
        outputTokens: total.outputTokens + usage.output_tokens,
        cacheReadTokens: total.cacheReadTokens + (usage.cache_read_input_tokens ?? 0),
        cacheWriteTokens: total.cacheWriteTokens + (usage.cache_creation_input_tokens ?? 0),
    }
}
