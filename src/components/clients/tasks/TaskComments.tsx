'use client'

import CommentThread from '@/components/shared/CommentThread'
import { useSWRPeople } from '@/services/clients'
import { apiAddTaskComment, apiDeleteTaskComment, useSWRTaskComments } from '@/services/tasks'

interface TaskCommentsProps {
    clientId: string
    taskId: string
    canComment: boolean
    /** After a comment is added or removed (the card's count) */
    onChanged: () => void
}

/** A task's comment thread, oldest first; the team can be @mentioned (Ctrl+Enter sends) */
export default function TaskComments({ clientId, taskId, canComment, onChanged }: TaskCommentsProps) {
    const comments = useSWRTaskComments(clientId, taskId)
    const people = useSWRPeople(canComment)

    return (
        <CommentThread
            heading="Comments"
            comments={comments.data}
            error={comments.error}
            onRetry={() => void comments.mutate()}
            canComment={canComment}
            people={people.data ?? []}
            onSend={async (body) => {
                const added = await apiAddTaskComment(clientId, taskId, { body })
                await comments.mutate((current) => [...(current ?? []), added], { revalidate: false })
                onChanged()
            }}
            onRemove={async (comment) => {
                await apiDeleteTaskComment(clientId, taskId, comment.id)
                await comments.mutate((current) => current?.filter((c) => c.id !== comment.id), { revalidate: false })
                onChanged()
            }}
        />
    )
}
