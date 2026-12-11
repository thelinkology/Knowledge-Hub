'use client'

import Link from 'next/link'
import { useState } from 'react'
import MarkdownContent from '@/components/shared/MarkdownContent'
import Spinner from '@/components/ui/Spinner'
import { toastError } from '@/components/ui/toast/toast'
import navigationIcon, { ChatIcon, CheckIcon, CopyIcon, WarningIcon } from '@/configs/icons.config'
import type { NavigationIconKey } from '@/configs/icons.config'
import type { ChatMessage, ChatSource, ChatSourceType } from '@/@types/chat/Chat'

/** What is being written now: the text so far and what Claude is doing */
export interface StreamingAnswer {
    text: string
    status: string | null
}

const SOURCE_ICON: Record<ChatSourceType, NavigationIconKey> = {
    article: 'article',
    asset: 'library',
    client: 'clients',
    file: 'folder',
    brd: 'brd',
    intake: 'intake',
    decisions: 'decisions',
    tasks: 'tasks',
}

function AssistantAvatar() {
    return (
        <span
            aria-hidden
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-lg text-primary"
        >
            <ChatIcon />
        </span>
    )
}

function Sources({ sources }: { sources: ChatSource[] }) {
    if (!sources.length) return null
    return (
        <div className="mt-3">
            <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">Read in the hub</p>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {sources.map((s) => (
                    <li key={s.path}>
                        <Link
                            href={s.path}
                            className="inline-flex max-w-72 items-center gap-1.5 rounded-lg border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:border-primary hover:text-primary dark:border-gray-700 dark:text-gray-200"
                        >
                            <span aria-hidden className="shrink-0">
                                {navigationIcon[SOURCE_ICON[s.type]]}
                            </span>
                            <span className="truncate">{s.title}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    )
}

function CopyAnswer({ text }: { text: string }) {
    const [copied, setCopied] = useState(false)
    if (!text) return null
    return (
        <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
            onClick={async () => {
                try {
                    await navigator.clipboard.writeText(text)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                } catch (e) {
                    toastError('The answer couldn’t be copied.', e)
                }
            }}
        >
            {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
            {copied ? 'Copied' : 'Copy'}
        </button>
    )
}

function Answer({ message }: { message: ChatMessage }) {
    return (
        <div className="flex gap-3">
            <AssistantAvatar />
            <div className="min-w-0 flex-1">
                {message.content ? (
                    <MarkdownContent className="chat-answer" images="internal">
                        {message.content}
                    </MarkdownContent>
                ) : null}
                {message.status === 'failed' && (
                    <p className="mt-1 flex items-start gap-1.5 text-sm text-error">
                        <WarningIcon aria-hidden className="mt-0.5 shrink-0" />
                        {message.error ?? 'The answer failed. Ask again.'}
                    </p>
                )}
                {message.status === 'stopped' && (
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">You stopped this answer.</p>
                )}
                {message.status === 'pending' && (
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                        Still being written. Reload the page in a moment to see it.
                    </p>
                )}
                <Sources sources={message.sources} />
                {message.status !== 'pending' && (
                    <div className="mt-2">
                        <CopyAnswer text={message.content} />
                    </div>
                )}
            </div>
        </div>
    )
}

function Question({ message }: { message: ChatMessage }) {
    return (
        <div className="flex justify-end">
            <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-gray-100 px-4 py-2.5 text-[15px] leading-6 text-gray-900 dark:bg-gray-800 dark:text-gray-100">
                {message.content}
            </p>
        </div>
    )
}

interface ChatMessageListProps {
    messages: ChatMessage[]
    streaming: StreamingAnswer | null
}

/** The conversation, oldest first, ending with the answer being written */
export default function ChatMessageList({ messages, streaming }: ChatMessageListProps) {
    return (
        <ol className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-1 py-4" aria-label="Conversation">
            {messages.map((m) => (
                <li key={m.id}>{m.role === 'user' ? <Question message={m} /> : <Answer message={m} />}</li>
            ))}
            {streaming && (
                <li aria-busy="true">
                    <div className="flex gap-3">
                        <AssistantAvatar />
                        <div className="min-w-0 flex-1">
                            {streaming.text && (
                                <MarkdownContent className="chat-answer" images="internal">
                                    {streaming.text}
                                </MarkdownContent>
                            )}
                            <p
                                role="status"
                                className="mt-1 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400"
                            >
                                <Spinner size={14} />
                                {streaming.status ?? (streaming.text ? 'Writing…' : 'Thinking…')}
                            </p>
                        </div>
                    </div>
                </li>
            )}
        </ol>
    )
}
