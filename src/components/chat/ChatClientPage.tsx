'use client'

import { useEffect, useRef, useState } from 'react'
import { useSWRConfig } from 'swr'
import Alert from '@/components/ui/Alert'
import Loading from '@/components/shared/Loading'
import { toastError } from '@/components/ui/toast/toast'
import ChatWelcome from './ChatWelcome'
import ChatComposer from './ChatComposer'
import ChatHistoryPanel from './ChatHistoryPanel'
import ChatMessageList, { type StreamingAnswer } from './ChatMessageList'
import { chatPath, getChatPath } from '@/configs/app.config'
import { apiGetConversation, isConversationsKey, streamChatMessage } from '@/services/chat'
import { ApiError } from '@/services/api'
import useSession from '@/utils/hooks/useSession'
import type { ChatConversation, ChatConversationSummary, ChatMessage } from '@/@types/chat/Chat'

interface ChatClientPageProps {
    /** The conversation opened by its URL (server-rendered), or null for a new chat */
    initial: ChatConversation | null
    /** ANTHROPIC_API_KEY is set on this deployment */
    configured: boolean
}

/** Shows the conversation's address without reloading the page (the answer keeps streaming) */
const showUrl = (path: string) => window.history.replaceState(null, '', path)

/**
 * Chat: a conversation with Claude about everything in the hub, and your earlier conversations on the right.
 * The answer streams in as it is written; Stop ends it (what was written is kept).
 */
export default function ChatClientPage({ initial, configured }: ChatClientPageProps) {
    const { user } = useSession()
    const { mutate } = useSWRConfig()
    const [conversationId, setConversationId] = useState<string | null>(initial?.conversation.id ?? null)
    const [messages, setMessages] = useState<ChatMessage[]>(initial?.messages ?? [])
    const [streaming, setStreaming] = useState<StreamingAnswer | null>(null)
    const [draft, setDraft] = useState('')
    const [opening, setOpening] = useState(false)
    const abortRef = useRef<AbortController | null>(null)
    const scrollRef = useRef<HTMLDivElement>(null)
    const stuckToBottom = useRef(true)

    const busy = streaming !== null
    const refreshList = () => void mutate(isConversationsKey)

    // Follow the answer as it grows, unless the person has scrolled up to read
    useEffect(() => {
        const el = scrollRef.current
        if (el && stuckToBottom.current) el.scrollTop = el.scrollHeight
    }, [messages, streaming])

    // Leaving the page stops the answer (the server saves what was written)
    useEffect(() => () => abortRef.current?.abort(), [])

    const send = async (question: string) => {
        const text = question.trim()
        if (!text || busy || !configured) return
        const asked: ChatMessage = {
            id: `local-${Date.now()}`,
            role: 'user',
            content: text,
            sources: [],
            status: 'complete',
            error: null,
            createdAt: new Date(),
        }
        setMessages((m) => [...m, asked])
        setDraft('')
        setStreaming({ text: '', status: null })
        stuckToBottom.current = true
        const controller = new AbortController()
        abortRef.current = controller
        let finished = false
        let shown = ''

        try {
            await streamChatMessage(
                { conversationId, message: text },
                {
                    signal: controller.signal,
                    onEvent: (event) => {
                        switch (event.type) {
                            case 'conversation':
                                setConversationId(event.conversation.id)
                                showUrl(getChatPath(event.conversation.id))
                                refreshList()
                                break
                            case 'status':
                                setStreaming((s) => s && { ...s, status: event.label })
                                break
                            case 'text':
                                shown += event.text
                                setStreaming((s) => s && { text: s.text + event.text, status: null })
                                break
                            case 'done':
                                finished = true
                                setMessages((m) => [...m, event.message])
                                break
                            case 'error':
                                finished = true
                                if (event.message) setMessages((m) => [...m, event.message!])
                                else toastError(event.error)
                                break
                        }
                    },
                },
            )
        } catch (e) {
            if (controller.signal.aborted) {
                // Stopped: show what was written (the server saves the same)
                finished = true
                setMessages((m) => [
                    ...m,
                    {
                        id: `local-stopped-${Date.now()}`,
                        role: 'assistant',
                        content: shown.trim(),
                        sources: [],
                        status: 'stopped',
                        error: null,
                        createdAt: new Date(),
                    },
                ])
            } else if (e instanceof ApiError && !shown) {
                // Refused before the answer started (busy, rate limit, not set up …): give the question back
                finished = true
                setMessages((m) => m.filter((x) => x.id !== asked.id))
                setDraft(text)
                toastError(e.message, e)
            } else {
                toastError('The answer was cut off. Reload the page to see what was saved.', e)
            }
        } finally {
            if (!finished && shown) {
                setMessages((m) => [
                    ...m,
                    {
                        id: `local-cut-${Date.now()}`,
                        role: 'assistant',
                        content: shown.trim(),
                        sources: [],
                        status: 'failed',
                        error: 'The connection dropped before the answer finished.',
                        createdAt: new Date(),
                    },
                ])
            }
            abortRef.current = null
            setStreaming(null)
            refreshList()
        }
    }

    const stop = () => abortRef.current?.abort()

    const newChat = () => {
        if (busy) return
        setConversationId(null)
        setMessages([])
        setDraft('')
        showUrl(chatPath)
    }

    const open = async (conversation: ChatConversationSummary) => {
        if (busy || conversation.id === conversationId) return
        setOpening(true)
        try {
            const loaded = await apiGetConversation(conversation.id)
            setConversationId(loaded.conversation.id)
            setMessages(loaded.messages)
            stuckToBottom.current = true
            showUrl(getChatPath(loaded.conversation.id))
        } catch (e) {
            toastError('That conversation couldn’t be opened.', e)
            refreshList()
        } finally {
            setOpening(false)
        }
    }

    const deleted = (id: string) => {
        if (id === conversationId) newChat()
    }

    const empty = messages.length === 0 && !busy
    return (
        <div className="grid min-h-[32rem] grid-cols-1 gap-4 lg:h-[calc(100dvh-11rem)] lg:grid-cols-[minmax(0,1fr)_20rem]">
            <h1 className="sr-only">Chat</h1>
            <section
                aria-label="Chat with Claude"
                className="flex min-h-[32rem] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white lg:min-h-0 dark:border-gray-700 dark:bg-gray-900"
            >
                {!configured && (
                    <Alert showIcon type="info" className="m-4 mb-0">
                        Chat isn’t set up on this site yet. An administrator needs to add an Anthropic API key
                        (ANTHROPIC_API_KEY) in Vercel and redeploy.
                    </Alert>
                )}
                <div
                    ref={scrollRef}
                    className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6"
                    onScroll={(e) => {
                        const el = e.currentTarget
                        stuckToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
                    }}
                >
                    {opening ? (
                        <Loading loading message="Opening the conversation…" />
                    ) : empty ? (
                        <ChatWelcome name={user?.name ?? ''} disabled={!configured} onAsk={(q) => void send(q)} />
                    ) : (
                        <ChatMessageList messages={messages} streaming={streaming} />
                    )}
                </div>
                <div className="px-4 pb-4 pt-2 sm:px-6">
                    <div className="mx-auto w-full max-w-4xl">
                        <ChatComposer
                            value={draft}
                            onChange={setDraft}
                            onSend={() => void send(draft)}
                            onStop={stop}
                            busy={busy}
                            disabled={!configured || opening}
                            autoFocus
                        />
                        <p className="mt-2 text-center text-xs text-gray-500 dark:text-gray-400">
                            Claude reads the hub to answer and can make mistakes. Check the linked pages before you rely
                            on an answer.
                        </p>
                    </div>
                </div>
            </section>
            <ChatHistoryPanel
                activeId={conversationId}
                busy={busy}
                onOpen={(c) => void open(c)}
                onNewChat={newChat}
                onDeleted={deleted}
            />
        </div>
    )
}
