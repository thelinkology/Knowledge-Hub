import useSWR, { type SWRConfiguration } from 'swr'
import api from '@/services/api'
import { tryParseDate } from '@/utils/parse'
import type {
    ChatConversation,
    ChatConversationSummary,
    ChatMessage,
    ChatStreamEvent,
    SendChatMessageInput,
} from '@/@types/chat/Chat'

export const ensureConversationSummary = (c: ChatConversationSummary): ChatConversationSummary => ({
    ...c,
    updatedAt: tryParseDate(c.updatedAt) as Date,
})

export const ensureChatMessage = (m: ChatMessage): ChatMessage => ({
    ...m,
    createdAt: tryParseDate(m.createdAt) as Date,
})

export const getConversationsUrl = (q = '') => `/chat/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`
export const getConversationUrl = (conversationId: string) => `/chat/conversations/${conversationId}`

/** Matches every cached conversation list (any search), to reload them after a question or a delete */
export const isConversationsKey = (key: unknown) => typeof key === 'string' && key.startsWith('/chat/conversations')

/** Your conversations, newest first (page-local: only the Chat page lists them) */
export const useSWRConversations = (q: string, config?: SWRConfiguration<ChatConversationSummary[]>) =>
    useSWR(
        getConversationsUrl(q),
        async () =>
            (await api.fetchJson<ChatConversationSummary[]>({ method: 'get', url: getConversationsUrl(q) })).map(
                ensureConversationSummary,
            ),
        { keepPreviousData: true, ...config },
    )

export const apiGetConversation = async (conversationId: string): Promise<ChatConversation> => {
    const data = await api.fetchJson<ChatConversation>({ method: 'get', url: getConversationUrl(conversationId) })
    return {
        conversation: ensureConversationSummary(data.conversation),
        messages: data.messages.map(ensureChatMessage),
    }
}

export const apiDeleteConversation = (conversationId: string) =>
    api.fetchJson<void>({ method: 'delete', url: getConversationUrl(conversationId) })

/** Asks a question; `onEvent` gets the answer as it is written. Abort `signal` to stop it. */
export const streamChatMessage = (
    input: SendChatMessageInput,
    { signal, onEvent }: { signal?: AbortSignal; onEvent: (event: ChatStreamEvent) => void },
) =>
    api.streamNdjson<ChatStreamEvent>('/chat', input, {
        signal,
        onEvent: (event) => {
            if (event.type === 'conversation')
                onEvent({ ...event, conversation: ensureConversationSummary(event.conversation) })
            else if (event.type === 'done') onEvent({ ...event, message: ensureChatMessage(event.message) })
            else if (event.type === 'error' && event.message)
                onEvent({ ...event, message: ensureChatMessage(event.message) })
            else onEvent(event)
        },
    })
