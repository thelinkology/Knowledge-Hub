import { apiAuthHandler, readJsonBody } from '@/server/routes/api'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { prepareChatTurn, streamChatTurn } from '@/server/actions/chat/agent'
import { SendChatMessageSchema, type ChatStreamEvent } from '@/@types/chat/Chat'

/** Claude may look several things up before it answers */
export const maxDuration = 300

/**
 * Asks Claude a question (a new conversation, or the next question in one). Errors before the answer starts
 * are normal JSON errors; then the answer streams as newline-delimited JSON events (ChatStreamEvent). Closing
 * the request stops the answer, and what was written so far is saved.
 */
export const POST = apiAuthHandler('chat.use', async (req, _ctx, user) => {
    const input = SendChatMessageSchema.parse(await readJsonBody(req))
    await enforceRateLimit('chatPerUser', user.id)
    const turn = await prepareChatTurn(user, input)

    const stop = new AbortController()
    req.signal.addEventListener('abort', () => stop.abort(), { once: true })
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
        start(controller) {
            const emit = (event: ChatStreamEvent) => {
                try {
                    controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
                } catch {
                    // The browser has gone: stop the answer (it is still saved)
                    stop.abort()
                }
            }
            void streamChatTurn(user, turn, stop.signal, emit).finally(() => {
                try {
                    controller.close()
                } catch {
                    // already closed by the browser
                }
            })
        },
        cancel() {
            stop.abort()
        },
    })
    return new Response(body, {
        headers: {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Accel-Buffering': 'no',
        },
    })
})
