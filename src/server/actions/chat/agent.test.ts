import { beforeEach, describe, expect, it, vi } from 'vitest'
import type Anthropic from '@anthropic-ai/sdk'
import type { ChatStreamEvent } from '@/@types/chat/Chat'
import type { FinishedTurn } from './index'

/*
 * The Chat agent loop with a scripted Claude: what it sends back on each call (the history must only grow),
 * what it saves, and how it ends on a refusal, a cut-off tool call, a mid-answer fallback and Stop.
 */

const scripted: { content: unknown[]; stop_reason: string; texts?: string[] }[] = []
const sent: Anthropic.Beta.MessageCreateParams[] = []

vi.mock('@/server/integrations/claude', () => ({
    claudeClient: () => ({
        beta: {
            messages: {
                stream: (params: Anthropic.Beta.MessageCreateParams) => {
                    // A deep copy: the loop must not change what it already sent
                    sent.push(JSON.parse(JSON.stringify(params)))
                    const next = scripted.shift()
                    if (!next) throw new Error('No scripted response left')
                    let onText: (delta: string) => void = () => undefined
                    return {
                        on(event: string, cb: (delta: string) => void) {
                            if (event === 'text') onText = cb
                            return this
                        },
                        async finalMessage() {
                            for (const t of next.texts ?? []) onText(t)
                            return {
                                content: next.content,
                                stop_reason: next.stop_reason,
                                usage: { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 50 },
                            }
                        },
                    }
                },
            },
        },
    }),
    chatModel: () => 'claude-opus-5-5',
}))

const finished: FinishedTurn[] = []
vi.mock('./index', () => ({
    createChatConversation: vi.fn(),
    deleteChatConversation: vi.fn(),
    startChatTurn: vi.fn(),
    loadChatHistory: vi.fn(),
    finishChatTurn: vi.fn(async (_conversationId: string, messageId: string, turn: FinishedTurn) => {
        finished.push(turn)
        return {
            id: messageId,
            role: 'assistant',
            content: turn.content,
            sources: turn.sources,
            status: turn.status,
            error: turn.error,
            createdAt: new Date(),
        }
    }),
}))

const runChatTool = vi.fn()
vi.mock('./tools', () => ({
    CHAT_TOOLS: [{ name: 'search_hub', input_schema: { type: 'object' } }],
    chatToolLabel: (name: string) => `Running ${name}`,
    runChatTool: (...args: unknown[]) => runChatTool(...args),
}))
vi.mock('./prompt', () => ({ composeChatSystemPrompt: vi.fn() }))
vi.mock('@/server/observability/reportError', () => ({ reportError: () => 'ref123' }))

const { streamChatTurn } = await import('./agent')

const user = {
    id: 'u1',
    email: 'e@example.com',
    name: 'Editor',
    role: 'editor',
    permissions: [],
    clientIds: null,
} as const
const history: Anthropic.Beta.BetaMessageParam[] = [
    { role: 'user', content: 'Earlier question' },
    { role: 'assistant', content: [{ type: 'text', text: 'Earlier answer' }] },
    { role: 'user', content: 'Which decisions are open for Contoso?' },
]
const turn = {
    conversationId: 'c1',
    created: null,
    messageId: 'm1',
    history: { systemPrompt: 'SYSTEM', model: 'claude-opus-5-5', messages: history },
}

const run = async (signal = new AbortController().signal) => {
    const events: ChatStreamEvent[] = []
    await streamChatTurn(user as never, turn, signal, (e) => events.push(e))
    return events
}

const toolUse = (id: string) => ({ type: 'tool_use', id, name: 'search_hub', input: { query: 'decisions' } })

beforeEach(() => {
    scripted.length = 0
    sent.length = 0
    finished.length = 0
    runChatTool.mockReset()
    runChatTool.mockResolvedValue({
        content: '{"results":[]}',
        isError: false,
        sources: [{ type: 'client', title: 'Contoso', path: '/clients/c' }],
    })
})

describe('streamChatTurn', () => {
    it('runs the tools, sends the history back unchanged with the results appended, and saves the turn', async () => {
        scripted.push(
            { content: [{ type: 'thinking', thinking: '', signature: 'sig' }, toolUse('t1')], stop_reason: 'tool_use' },
            {
                content: [{ type: 'text', text: 'D-004 is open.' }],
                stop_reason: 'end_turn',
                texts: ['D-004 ', 'is open.'],
            },
        )
        const events = await run()

        expect(sent).toHaveLength(2)
        for (const params of sent) {
            expect(params.system).toBe('SYSTEM')
            expect(params.thinking).toEqual({
                type: 'adaptive',
                block_binding: { prefix_mismatch_behavior: 'drop_block' },
            })
            expect(params.fallbacks).toBe('default')
            expect(params.betas).toContain('server-side-fallback-2026-07-01')
        }
        // The second call starts with exactly what the first one sent
        expect(sent[1].messages.slice(0, history.length)).toEqual(sent[0].messages)
        expect(sent[1].messages.slice(history.length)).toEqual([
            { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'sig' }, toolUse('t1')] },
            { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{"results":[]}' }] },
        ])
        expect(runChatTool).toHaveBeenCalledWith(user, 'search_hub', { query: 'decisions' })

        expect(finished[0]).toMatchObject({
            content: 'D-004 is open.',
            status: 'complete',
            error: null,
            sources: [{ type: 'client', title: 'Contoso', path: '/clients/c' }],
            usage: { calls: 2, inputTokens: 200, outputTokens: 20, cacheReadTokens: 100 },
        })
        expect(finished[0].apiMessages).toHaveLength(3)
        expect(events.map((e) => e.type)).toEqual(['status', 'text', 'text', 'done'])
    })

    it('saves nothing of a refused response and reports it', async () => {
        scripted.push({ content: [], stop_reason: 'refusal' })
        const events = await run()
        expect(finished[0]).toMatchObject({ status: 'failed', apiMessages: [], content: '' })
        expect(events.at(-1)).toMatchObject({ type: 'error', code: 'CHAT_FAILED' })
    })

    it('never runs a tool call cut off at max_tokens', async () => {
        scripted.push({ content: [toolUse('t1')], stop_reason: 'max_tokens' })
        await run()
        expect(runChatTool).not.toHaveBeenCalled()
        expect(finished[0]).toMatchObject({ status: 'failed', apiMessages: [] })
    })

    it('drops the declined attempt’s thinking and tool calls after a mid-answer fallback', async () => {
        scripted.push({
            content: [
                { type: 'thinking', thinking: '', signature: 's' },
                toolUse('declined'),
                { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' } },
                { type: 'text', text: 'Answer from the fallback model.' },
            ],
            stop_reason: 'end_turn',
        })
        await run()
        expect(runChatTool).not.toHaveBeenCalled()
        expect(finished[0].apiMessages).toEqual([
            {
                role: 'assistant',
                content: [
                    { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' } },
                    { type: 'text', text: 'Answer from the fallback model.' },
                ],
            },
        ])
        expect(finished[0].content).toBe('Answer from the fallback model.')
    })

    it('stops after the running tools when stopped, keeping every call answered', async () => {
        const stop = new AbortController()
        scripted.push({ content: [toolUse('t1'), toolUse('t2')], stop_reason: 'tool_use' })
        runChatTool.mockImplementation(async () => {
            stop.abort()
            return { content: 'ok', isError: true, sources: [] }
        })
        const events = await run(stop.signal)
        expect(sent).toHaveLength(1)
        expect(finished[0].status).toBe('stopped')
        expect(finished[0].apiMessages[1]).toEqual({
            role: 'user',
            content: [
                { type: 'tool_result', tool_use_id: 't1', content: 'ok', is_error: true },
                { type: 'tool_result', tool_use_id: 't2', content: 'ok', is_error: true },
            ],
        })
        expect(events.at(-1)).toMatchObject({ type: 'done' })
    })

    it('asks for an answer without tools after the last allowed round', async () => {
        for (let i = 0; i < 12; i++) scripted.push({ content: [toolUse(`t${i}`)], stop_reason: 'tool_use' })
        scripted.push({ content: [{ type: 'text', text: 'Here is what I found.' }], stop_reason: 'end_turn' })
        await run()
        expect(sent).toHaveLength(13)
        expect(sent[11].tool_choice).toBeUndefined()
        expect(sent[12].tool_choice).toEqual({ type: 'none' })
        expect(finished[0].status).toBe('complete')
    })
})
