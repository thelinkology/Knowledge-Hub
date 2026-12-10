import 'server-only'
import type Anthropic from '@anthropic-ai/sdk'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { asArray, toJson } from '@/server/data/supabase/json'
import { DataError, NotFoundError } from '@/@types/errors'
import { CHAT_SOURCE_TYPES } from '@/@types/chat/Chat'
import { chatTitleOf, type ChatUsage } from '@/utils/chat'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type {
    ChatConversation,
    ChatConversationSummary,
    ChatListQuery,
    ChatMessage,
    ChatMessageStatus,
    ChatSource,
} from '@/@types/chat/Chat'

/*
 * Chat conversations (editors and administrators, chat.use). Each person sees only their own: anyone else's
 * conversation is a 404. The agent loop (./agent.ts) starts a turn here, replays the history and saves the
 * answer.
 */

/** Turns (question + answer) a conversation may hold before a new chat is needed */
const MAX_TURNS = 100

const CONVERSATION_SELECT = 'id, title, preview, updated_at'
const MESSAGE_SELECT = 'id, role, content, sources, status, error, created_at'

interface ConversationRow {
    id: string
    title: string
    preview: string
    updated_at: string
}

interface MessageRow {
    id: string
    role: 'user' | 'assistant'
    content: string
    sources: unknown
    status: ChatMessageStatus
    error: string | null
    created_at: string
}

const conversationNotFound = () =>
    new NotFoundError('That conversation doesn’t exist any more. Start a new chat.', 'CONVERSATION_NOT_FOUND')

const mapConversation = (row: ConversationRow): ChatConversationSummary => ({
    id: row.id,
    title: row.title,
    preview: row.preview,
    updatedAt: new Date(row.updated_at),
})

const isSource = (value: unknown): value is ChatSource => {
    const v = value as Partial<ChatSource> | null
    return (
        !!v &&
        typeof v.title === 'string' &&
        typeof v.path === 'string' &&
        (CHAT_SOURCE_TYPES as readonly string[]).includes(v.type ?? '')
    )
}

const mapMessage = (row: MessageRow): ChatMessage => ({
    id: row.id,
    role: row.role,
    content: row.content,
    sources: asArray(row.sources).filter(isSource),
    status: row.status,
    error: row.error,
    createdAt: new Date(row.created_at),
})

/** "%" and "_" typed in the search box are matched literally */
const likePattern = (q: string) => `%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`

export async function getChatConversations(
    user: SessionUser,
    query: ChatListQuery = {},
): Promise<ChatConversationSummary[]> {
    let q = supabaseAdmin()
        .from('chat_conversations')
        .select(CONVERSATION_SELECT)
        .eq('owner_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(200)
    if (query.q) q = q.ilike('search', likePattern(query.q))
    return unwrap(await q, 'load your conversations').map(mapConversation)
}

async function findConversation(user: SessionUser, conversationId: string) {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('chat_conversations')
            .select(`${CONVERSATION_SELECT}, owner_id, system_prompt, model`)
            .eq('id', conversationId)
            .maybeSingle(),
        'find the conversation',
    )
    if (!row || row.owner_id !== user.id) throw conversationNotFound()
    return row
}

export async function getChatConversation(user: SessionUser, conversationId: string): Promise<ChatConversation> {
    const row = await findConversation(user, conversationId)
    const messages = unwrap(
        await supabaseAdmin()
            .from('chat_messages')
            .select(MESSAGE_SELECT)
            .eq('conversation_id', conversationId)
            .order('position'),
        'load the conversation',
    )
    return { conversation: mapConversation(row), messages: messages.map((m) => mapMessage(m as MessageRow)) }
}

export async function deleteChatConversation(user: SessionUser, conversationId: string) {
    await findConversation(user, conversationId)
    check(
        await supabaseAdmin().from('chat_conversations').delete().eq('id', conversationId).eq('owner_id', user.id),
        'delete the conversation',
    )
}

/** A new conversation, titled from its first question, with its system prompt and model frozen */
export async function createChatConversation(
    user: SessionUser,
    question: string,
    systemPrompt: string,
    model: string,
): Promise<ChatConversationSummary> {
    const row = unwrap(
        await supabaseAdmin()
            .from('chat_conversations')
            .insert({ owner_id: user.id, title: chatTitleOf(question), system_prompt: systemPrompt, model })
            .select(CONVERSATION_SELECT)
            .single(),
        'start the conversation',
    )
    return mapConversation(row)
}

/** Adds the question and a pending answer; returns the answer's id (CHAT_BUSY while one is being written) */
export async function startChatTurn(user: SessionUser, conversationId: string, question: string): Promise<string> {
    const { count } = await supabaseAdmin()
        .from('chat_messages')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', conversationId)
    if ((count ?? 0) >= MAX_TURNS * 2) {
        throw new DataError(
            'This conversation is as long as a chat can be. Start a new chat (you can paste in what matters from this one).',
            'CHAT_TOO_LONG',
        )
    }
    const result = await supabaseAdmin().rpc('start_chat_turn', {
        p_conversation_id: conversationId,
        p_owner_id: user.id,
        p_question: question,
    })
    if (result.error) throw toAppError(result.error, 'send your question')
    return result.data as string
}

export interface ChatHistory {
    systemPrompt: string
    model: string
    /** Every finished turn, replayed exactly as first sent, ending with the new question */
    messages: Anthropic.Beta.BetaMessageParam[]
}

/**
 * The conversation as Claude saw it: each question as its text, each answer as the API messages it added
 * (thinking, tool calls and results). Answers still being written are left out.
 */
export async function loadChatHistory(user: SessionUser, conversationId: string): Promise<ChatHistory> {
    const conversation = await findConversation(user, conversationId)
    const rows = unwrap(
        await supabaseAdmin()
            .from('chat_messages')
            .select('role, content, api_messages, status')
            .eq('conversation_id', conversationId)
            .neq('status', 'pending')
            .order('position'),
        'load the conversation',
    )
    const messages: Anthropic.Beta.BetaMessageParam[] = []
    for (const row of rows) {
        if (row.role === 'user') messages.push({ role: 'user', content: row.content })
        else messages.push(...(JSON.parse(row.api_messages) as Anthropic.Beta.BetaMessageParam[]))
    }
    return { systemPrompt: conversation.system_prompt, model: conversation.model, messages }
}

export interface FinishedTurn {
    content: string
    /** The API messages the turn added, sent back as they are on every later turn */
    apiMessages: Anthropic.Beta.BetaMessageParam[]
    sources: ChatSource[]
    status: Exclude<ChatMessageStatus, 'pending'>
    error: string | null
    usage: ChatUsage
}

/** Saves the answer (also when it stopped or failed part-way: what Claude did so far stays in the history) */
export async function finishChatTurn(conversationId: string, messageId: string, turn: FinishedTurn) {
    const db = supabaseAdmin()
    const row = unwrap(
        await db
            .from('chat_messages')
            .update({
                content: turn.content.slice(0, 200000),
                api_messages: JSON.stringify(turn.apiMessages),
                sources: toJson(turn.sources),
                status: turn.status,
                error: turn.error?.slice(0, 1000) ?? null,
                usage: toJson(turn.usage),
            })
            .eq('id', messageId)
            .select(MESSAGE_SELECT)
            .single(),
        'save the answer',
    )
    check(
        await db.from('chat_conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId),
        'save the conversation',
    )
    return mapMessage(row as MessageRow)
}
