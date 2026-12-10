import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { claudeClient, chatModel } from '@/server/integrations/claude'
import { reportError } from '@/server/observability/reportError'
import {
    createChatConversation,
    deleteChatConversation,
    finishChatTurn,
    loadChatHistory,
    startChatTurn,
    type ChatHistory,
    type FinishedTurn,
} from './index'
import { composeChatSystemPrompt } from './prompt'
import { CHAT_TOOLS, chatToolLabel, runChatTool } from './tools'
import { addUsage, answerTextOf, emptyUsage, mergeSources, withoutDeclinedAttempt } from '@/utils/chat'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { ChatConversationSummary, ChatSource, ChatStreamEvent, SendChatMessageInput } from '@/@types/chat/Chat'

/*
 * One answer in Chat: Claude (the conversation's model, Claude Opus 5.5 by default) with the hub's read-only
 * tools, looping until it has answered. The loop is ours (not the SDK's tool runner) because it runs each tool
 * as the person asking, streams its own progress events to the browser, and saves the turn.
 *
 * The history is append-only: each turn's API messages (thinking, tool calls and results) are saved and sent
 * back unchanged, with the conversation's frozen system prompt and the same tools, so Claude's preserved
 * thinking stays valid and the prompt cache keeps hitting. If the tools change in a later release, old
 * conversations still work: `drop_block` makes the API drop reasoning bound to the old prefix instead of
 * failing the request.
 */

const BETAS: Anthropic.Beta.AnthropicBeta[] = [
    // Server-side fallback when a safety classifier declines (fallbacks: 'default' below)
    'server-side-fallback-2026-07-01',
    // thinking.block_binding.prefix_mismatch_behavior
    'thinking-binding-controls-2026-08-01',
]

/** Models that accept `fallbacks: 'default'` (others answer without a fallback) */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2'])

/** Rounds of tool calls before Claude is asked to answer with what it has */
const MAX_TOOL_ROUNDS = 12

/** Re-issues of one model call whose streamed tool input couldn't be parsed */
const MAX_PARSE_RETRIES = 2

export interface PreparedChatTurn {
    conversationId: string
    /** Set when this question started the conversation */
    created: ChatConversationSummary | null
    messageId: string
    history: ChatHistory
}

/**
 * Everything that can fail before the answer starts (so it fails as a normal error response): Chat set up,
 * the conversation started or continued, the question and a pending answer saved.
 */
export async function prepareChatTurn(user: SessionUser, input: SendChatMessageInput): Promise<PreparedChatTurn> {
    claudeClient()
    let created: ChatConversationSummary | null = null
    if (!input.conversationId) {
        created = await createChatConversation(user, input.message, await composeChatSystemPrompt(user), chatModel())
    }
    const conversationId = input.conversationId ?? created!.id
    try {
        const messageId = await startChatTurn(user, conversationId, input.message)
        return { conversationId, created, messageId, history: await loadChatHistory(user, conversationId) }
    } catch (error) {
        if (created) await deleteChatConversation(user, created.id).catch(() => undefined)
        throw error
    }
}

/** What the person is told when the answer couldn't be written (unexpected errors get a reference) */
function describeFailure(error: unknown): string {
    if (error instanceof Anthropic.RateLimitError) {
        return 'Claude is handling too many requests right now. Wait a minute and ask again.'
    }
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
        reportError(error, { source: 'server', path: '/api/chat' })
        return 'Anthropic refused the hub’s API key. An administrator needs to check ANTHROPIC_API_KEY.'
    }
    if (error instanceof Anthropic.APIConnectionError) {
        return 'The hub couldn’t reach Claude. Check back in a moment and ask again.'
    }
    if (error instanceof Anthropic.APIError && (error.status ?? 0) >= 500) {
        return 'Claude is overloaded or unavailable right now. Try again shortly.'
    }
    const reference = reportError(error, { source: 'server', path: '/api/chat' })
    return `Something went wrong while Claude was answering (reference ${reference}). Ask again, or start a new chat.`
}

/**
 * Writes the answer, sending events through `emit` as it goes, and saves it. Never throws: a failure ends
 * with an `error` event (and what was done so far is saved). `signal` stops it (the Stop button, or the
 * person leaving the page).
 */
export async function streamChatTurn(
    user: SessionUser,
    turn: PreparedChatTurn,
    signal: AbortSignal,
    emit: (event: ChatStreamEvent) => void,
): Promise<void> {
    const { systemPrompt, model, messages: history } = turn.history
    if (turn.created) emit({ type: 'conversation', conversation: turn.created })

    const added: Anthropic.Beta.BetaMessageParam[] = []
    const responses: Anthropic.Beta.BetaContentBlock[][] = []
    let sources: ChatSource[] = []
    let usage = emptyUsage(model)
    let status: FinishedTurn['status'] = 'complete'
    let failure: string | null = null
    /** Text of the model call in progress (shown, but not part of the saved API messages if it is cut off) */
    let partial = ''

    try {
        const anthropic = claudeClient()
        let parseRetries = 0
        for (let round = 0; ; round++) {
            partial = ''
            const shownBefore = answerTextOf(responses) !== ''
            const stream = anthropic.beta.messages.stream(
                {
                    model,
                    max_tokens: 32000,
                    system: systemPrompt,
                    tools: CHAT_TOOLS,
                    messages: [...history, ...added],
                    thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
                    output_config: { effort: 'medium' },
                    // Caches the conversation so far: the next call (and the next question) reads it at a tenth of the price
                    cache_control: { type: 'ephemeral' },
                    // After many lookups, answer with what has been found (tool_choice is outside the cached prefix)
                    ...(round >= MAX_TOOL_ROUNDS ? { tool_choice: { type: 'none' as const } } : {}),
                    ...(FALLBACK_MODELS.has(model) ? { fallbacks: 'default' as const } : {}),
                    betas: BETAS,
                },
                { signal },
            )
            stream.on('text', (delta) => {
                if (!partial && shownBefore) emit({ type: 'text', text: '\n\n' })
                partial += delta
                emit({ type: 'text', text: delta })
            })

            let message: Anthropic.Beta.BetaMessage
            try {
                message = await stream.finalMessage()
                parseRetries = 0
            } catch (error) {
                // A tool input that couldn't be parsed at all: ask again (API errors and Stop end the turn)
                if (error instanceof Anthropic.APIError || signal.aborted || parseRetries++ >= MAX_PARSE_RETRIES) {
                    throw error
                }
                continue
            }
            usage = addUsage(usage, message.usage)
            partial = ''

            if (message.stop_reason === 'refusal') {
                status = 'failed'
                failure = 'Claude declined to answer this. Try asking it another way.'
                break
            }
            const content = withoutDeclinedAttempt(message.content)
            const calls = content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
            if (message.stop_reason === 'max_tokens' && calls.length) {
                // A tool call cut off part-way is never run (and the half-written turn isn't kept)
                status = 'failed'
                failure = 'The answer got too long. Ask a narrower question.'
                break
            }
            responses.push(content)
            added.push({ role: 'assistant', content })
            if (message.stop_reason === 'pause_turn') continue
            if (!calls.length) break

            for (const call of calls) emit({ type: 'status', label: chatToolLabel(call.name, call.input) })
            const results = await Promise.all(calls.map((call) => runChatTool(user, call.name, call.input)))
            // Every call gets its result, in one message, so the history stays valid even if stopped now
            added.push({
                role: 'user',
                content: calls.map((call, i) => ({
                    type: 'tool_result' as const,
                    tool_use_id: call.id,
                    content: results[i].content,
                    ...(results[i].isError ? { is_error: true } : {}),
                })),
            })
            for (const result of results) sources = mergeSources(sources, result.sources)
            if (signal.aborted) {
                status = 'stopped'
                break
            }
        }
    } catch (error) {
        if (signal.aborted || error instanceof Anthropic.APIUserAbortError) {
            status = 'stopped'
        } else {
            status = 'failed'
            failure = describeFailure(error)
        }
    }

    // The text the person saw: finished responses, plus the response cut off by Stop
    const shown = [answerTextOf(responses), status === 'stopped' ? partial.trim() : ''].filter(Boolean).join('\n\n')
    try {
        const saved = await finishChatTurn(turn.conversationId, turn.messageId, {
            content: shown,
            apiMessages: added,
            sources,
            status,
            error: status === 'stopped' ? 'You stopped this answer.' : failure,
            usage,
        })
        if (status === 'failed')
            emit({ type: 'error', error: failure ?? 'The answer failed.', code: 'CHAT_FAILED', message: saved })
        else emit({ type: 'done', message: saved })
    } catch (error) {
        const reference = reportError(error, { source: 'server', path: '/api/chat' })
        emit({
            type: 'error',
            error: `The answer couldn’t be saved (reference ${reference}). Reload the page.`,
            code: 'CHAT_NOT_SAVED',
        })
    }
}
