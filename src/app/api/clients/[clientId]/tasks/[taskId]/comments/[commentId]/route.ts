import { apiAuthHandler, readId } from '@/server/routes/api'
import { getEmptyResponse } from '@/server/utils/response'
import { deleteTaskComment } from '@/server/actions/tasks'

/** Removes a comment (its author, or an administrator) */
export const DELETE = apiAuthHandler<{ clientId: string; taskId: string; commentId: string }>(
    'clients.manage',
    async (_req, ctx, user) => {
        const params = await ctx.params
        await deleteTaskComment(
            user,
            readId(params.clientId, 'client'),
            readId(params.taskId, 'task'),
            readId(params.commentId, 'comment'),
        )
        return getEmptyResponse()
    },
)
