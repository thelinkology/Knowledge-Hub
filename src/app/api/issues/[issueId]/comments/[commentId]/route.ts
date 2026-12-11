import { apiAuthHandler, readId } from '@/server/routes/api'
import { getEmptyResponse } from '@/server/utils/response'
import { deleteIssueComment } from '@/server/actions/issues'

type Params = { issueId: string; commentId: string }

/** Removes a comment (its author, or an administrator) */
export const DELETE = apiAuthHandler<Params>('issues.use', async (_req, ctx, user) => {
    const params = await ctx.params
    await deleteIssueComment(user, readId(params.issueId, 'issue'), readId(params.commentId, 'comment'))
    return getEmptyResponse()
})
