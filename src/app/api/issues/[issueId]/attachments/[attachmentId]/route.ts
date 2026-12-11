import { apiAuthHandler, readId } from '@/server/routes/api'
import { getEmptyResponse } from '@/server/utils/response'
import { deleteIssueAttachment } from '@/server/actions/issues'

type Params = { issueId: string; attachmentId: string }

/** Removes an attachment (whoever attached it, or the team) */
export const DELETE = apiAuthHandler<Params>('issues.use', async (_req, ctx, user) => {
    const params = await ctx.params
    await deleteIssueAttachment(user, readId(params.issueId, 'issue'), readId(params.attachmentId, 'attachment'))
    return getEmptyResponse()
})
