'use client'

import { useId, useState, type KeyboardEvent } from 'react'
import Button from '@/components/ui/Button'
import { toastError } from '@/components/ui/toast/toast'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import UserAvatar from '@/components/shared/UserAvatar'
import { DeleteIcon, SubmitIcon } from '@/configs/icons.config'
import { apiAddTaskComment, apiDeleteTaskComment, useSWRTaskComments } from '@/services/tasks'
import { formatDate, formatDateTime } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import type { TaskComment } from '@/@types/tasks/ClientTask'

interface TaskCommentsProps {
    clientId: string
    taskId: string
    canComment: boolean
    /** After a comment is added or removed (the card's count) */
    onChanged: () => void
}

/** A task's comment thread, oldest first, with a box to write the next one (Ctrl+Enter sends) */
export default function TaskComments({ clientId, taskId, canComment, onChanged }: TaskCommentsProps) {
    const id = useId()
    const { user } = useSession()
    const comments = useSWRTaskComments(clientId, taskId)
    const [draft, setDraft] = useState('')
    const [sending, setSending] = useState(false)

    const send = async () => {
        if (!draft.trim() || sending) return
        setSending(true)
        try {
            const added = await apiAddTaskComment(clientId, taskId, { body: draft })
            await comments.mutate((current) => [...(current ?? []), added], { revalidate: false })
            setDraft('')
            onChanged()
        } catch (error) {
            toastError('The comment couldn’t be added.', error)
        } finally {
            setSending(false)
        }
    }

    const remove = async (comment: TaskComment) => {
        try {
            await apiDeleteTaskComment(clientId, taskId, comment.id)
            await comments.mutate((current) => current?.filter((c) => c.id !== comment.id), { revalidate: false })
            onChanged()
        } catch (error) {
            toastError('The comment couldn’t be removed.', error)
        }
    }

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            void send()
        }
    }

    return (
        <section aria-labelledby={`${id}-heading`}>
            <h6 id={`${id}-heading`} className="mb-3 border-b border-gray-200 pb-2 dark:border-gray-700">
                Comments{comments.data?.length ? ` (${comments.data.length})` : ''}
            </h6>
            {comments.error && !comments.data ? (
                <ErrorState message={tryGetErrorMessage(comments.error)} onRetry={() => void comments.mutate()} />
            ) : (
                <Loading loading={!comments.data} message="Loading comments…">
                    <ul className="mb-4 space-y-4">
                        {comments.data?.map((comment) => (
                            <li key={comment.id} className="group flex gap-3">
                                <UserAvatar
                                    userId={comment.authorId ?? comment.id}
                                    name={comment.authorName ?? '?'}
                                    size={32}
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm">
                                        <span className="font-semibold text-gray-900 dark:text-gray-100">
                                            {comment.authorName ?? 'Former user'}
                                        </span>
                                        <span className="text-gray-400"> | </span>
                                        <span
                                            className="text-gray-500 dark:text-gray-400"
                                            title={formatDateTime(comment.createdAt)}
                                        >
                                            {formatDate(comment.createdAt)}
                                        </span>
                                    </p>
                                    {/* Plain text with its line breaks, never rendered as HTML */}
                                    <p className="mt-1 text-sm whitespace-pre-wrap break-words text-gray-600 dark:text-gray-300">
                                        {comment.body}
                                    </p>
                                </div>
                                {canComment && (comment.authorId === user?.id || user?.role === 'admin') && (
                                    <Button
                                        size="xs"
                                        variant="plain"
                                        icon={<DeleteIcon />}
                                        aria-label="Remove this comment"
                                        title="Remove"
                                        className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                                        onClick={() => void remove(comment)}
                                    />
                                )}
                            </li>
                        ))}
                        {comments.data?.length === 0 && (
                            <li className="text-sm text-gray-500 dark:text-gray-400">No comments yet.</li>
                        )}
                    </ul>
                </Loading>
            )}
            {canComment && (
                <div className="flex gap-3">
                    {user && <UserAvatar userId={user.id} name={user.name} size={32} />}
                    <div className="relative flex-1">
                        <label htmlFor={`${id}-new`} className="sr-only">
                            Write a comment
                        </label>
                        <textarea
                            id={`${id}-new`}
                            rows={3}
                            maxLength={5000}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={onKeyDown}
                            placeholder="Write a comment… (Ctrl+Enter sends)"
                            className="w-full resize-y rounded-xl border border-transparent bg-gray-100 p-3 pb-10 text-sm outline-none focus:border-primary focus:bg-white dark:bg-gray-800 dark:focus:bg-gray-900"
                        />
                        <Button
                            size="xs"
                            variant="plain"
                            icon={<SubmitIcon />}
                            iconAlignment="end"
                            loading={sending}
                            disabled={!draft.trim()}
                            onClick={() => void send()}
                            className="absolute right-2 bottom-3 text-primary"
                        >
                            Send
                        </Button>
                    </div>
                </div>
            )}
        </section>
    )
}
