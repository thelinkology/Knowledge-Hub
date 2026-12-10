import { z } from 'zod'

/*
 * Chat (editors and administrators): conversations with Claude about everything in the hub. The browser sends
 * a question to POST /api/chat and reads the answer as it is written (newline-delimited JSON events); saved
 * conversations are listed and opened through /api/chat/conversations.
 */

export const CHAT_SOURCE_TYPES = ['article', 'asset', 'client', 'file', 'brd', 'intake', 'decisions', 'tasks'] as const
export type ChatSourceType = (typeof CHAT_SOURCE_TYPES)[number]

/** Something an answer read in the hub, with the page it opens */
export interface ChatSource {
    type: ChatSourceType
    title: string
    path: string
}

export type ChatMessageStatus = 'pending' | 'complete' | 'stopped' | 'failed'

export interface ChatConversationSummary {
    id: string
    title: string
    /** The first question, shortened */
    preview: string
    updatedAt: Date
}

export interface ChatMessage {
    id: string
    role: 'user' | 'assistant'
    /** The question, or the answer (Markdown) */
    content: string
    sources: ChatSource[]
    status: ChatMessageStatus
    /** Why an answer stopped or failed */
    error: string | null
    createdAt: Date
}

/** GET /api/chat/conversations/[conversationId] */
export interface ChatConversation {
    conversation: ChatConversationSummary
    messages: ChatMessage[]
}

/** GET /api/chat/conversations?q= */
export const ChatListQuerySchema = z.object({
    q: z.string().trim().max(100).optional(),
})
export type ChatListQuery = z.infer<typeof ChatListQuerySchema>

export const MAX_CHAT_QUESTION = 8000

/** POST /api/chat: a question in a conversation (null = start a new one) */
export const SendChatMessageSchema = z.object({
    conversationId: z.string().uuid().nullable().default(null),
    message: z
        .string()
        .trim()
        .min(1, 'Type a question.')
        .max(MAX_CHAT_QUESTION, `Keep a question under ${MAX_CHAT_QUESTION} characters.`),
})
export type SendChatMessageInput = z.infer<typeof SendChatMessageSchema>

/** One line of the POST /api/chat response */
export type ChatStreamEvent =
    /** A new conversation was started (first event of its first answer) */
    | { type: 'conversation'; conversation: ChatConversationSummary }
    /** What Claude is doing now, e.g. "Searching the hub for “approval levels”" */
    | { type: 'status'; label: string }
    /** More of the answer's text */
    | { type: 'text'; text: string }
    /** The saved answer: it replaces what was streamed */
    | { type: 'done'; message: ChatMessage }
    /** The answer couldn't be written; `message`, when present, is what was saved */
    | { type: 'error'; error: string; code: string; message?: ChatMessage }
