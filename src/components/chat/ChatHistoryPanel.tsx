'use client'

import { useState } from 'react'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import { toastError } from '@/components/ui/toast/toast'
import { AddIcon, DeleteIcon, SearchIcon } from '@/configs/icons.config'
import { apiDeleteConversation, useSWRConversations } from '@/services/chat'
import useDebouncedValue from '@/utils/hooks/useDebouncedValue'
import classNames from '@/utils/classNames'
import type { ChatConversationSummary } from '@/@types/chat/Chat'

interface ChatHistoryPanelProps {
    activeId: string | null
    /** While an answer is being written, switching conversations is paused */
    busy: boolean
    onOpen: (conversation: ChatConversationSummary) => void
    onNewChat: () => void
    onDeleted: (conversationId: string) => void
}

/** Your conversations: search, open, delete, and New chat */
export default function ChatHistoryPanel({ activeId, busy, onOpen, onNewChat, onDeleted }: ChatHistoryPanelProps) {
    const [search, setSearch] = useState('')
    const q = useDebouncedValue(search.trim(), 300)
    const { data, error, isLoading, mutate } = useSWRConversations(q)
    const [deleting, setDeleting] = useState<ChatConversationSummary | null>(null)
    const [working, setWorking] = useState(false)

    const remove = async () => {
        if (!deleting) return
        setWorking(true)
        try {
            await apiDeleteConversation(deleting.id)
            onDeleted(deleting.id)
            await mutate()
            setDeleting(null)
        } catch (e) {
            toastError('The conversation couldn’t be deleted.', e)
        } finally {
            setWorking(false)
        }
    }

    return (
        <aside
            aria-label="Your conversations"
            className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
        >
            <div className="border-b border-gray-200 p-3 dark:border-gray-700">
                <Input
                    size="sm"
                    type="search"
                    value={search}
                    placeholder="Search chat"
                    aria-label="Search your conversations"
                    prefix={<SearchIcon className="text-lg" aria-hidden />}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
                {error ? (
                    <p className="p-3 text-sm text-error">
                        Your conversations couldn’t be loaded.{' '}
                        <button type="button" className="underline" onClick={() => void mutate()}>
                            Try again
                        </button>
                    </p>
                ) : !data && isLoading ? (
                    <p className="p-3 text-sm text-gray-500">Loading…</p>
                ) : !data?.length ? (
                    <p className="p-3 text-sm text-gray-500 dark:text-gray-400">
                        {q ? 'No conversations match.' : 'Your conversations will appear here.'}
                    </p>
                ) : (
                    <ul className="flex flex-col gap-0.5">
                        {data.map((c) => (
                            <li key={c.id} className="group relative">
                                <button
                                    type="button"
                                    disabled={busy && c.id !== activeId}
                                    aria-current={c.id === activeId ? 'true' : undefined}
                                    onClick={() => onOpen(c)}
                                    className={classNames(
                                        'block w-full rounded-xl px-3 py-2.5 pr-9 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60',
                                        c.id === activeId
                                            ? 'bg-primary-subtle'
                                            : 'hover:bg-gray-100 dark:hover:bg-gray-800',
                                    )}
                                >
                                    <span className="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                                        {c.title}
                                    </span>
                                    <span className="block truncate text-sm text-gray-500 dark:text-gray-400">
                                        {c.preview}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    disabled={busy && c.id === activeId}
                                    aria-label={`Delete “${c.title}”`}
                                    title="Delete"
                                    onClick={() => setDeleting(c)}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-gray-400 opacity-0 transition-opacity hover:bg-gray-200 hover:text-error focus-visible:opacity-100 group-hover:opacity-100 disabled:hidden dark:hover:bg-gray-700"
                                >
                                    <DeleteIcon aria-hidden />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <div className="p-3">
                <Button block variant="solid" icon={<AddIcon />} disabled={busy} onClick={onNewChat}>
                    New chat
                </Button>
            </div>
            <ConfirmDialog
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                type="danger"
                title="Delete this conversation?"
                confirmText="Delete"
                onConfirm={() => void remove()}
                loading={working}
            >
                “{deleting?.title}” and its answers are deleted. This can’t be undone. Nothing in the hub itself
                changes.
            </ConfirmDialog>
        </aside>
    )
}
