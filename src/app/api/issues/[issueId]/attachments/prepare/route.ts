import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { getJsonResponse } from '@/server/utils/response'
import { prepareIssueAttachment } from '@/server/actions/issues'
import { PrepareIssueAttachmentSchema } from '@/@types/issues/ClientIssue'

type Params = { issueId: string }

/** Step 1 of an upload: a one-time upload link for a path the server chooses */
export const POST = apiAuthHandler<Params>('issues.use', async (req, ctx, user) => {
    const issueId = readId((await ctx.params).issueId, 'issue')
    const input = PrepareIssueAttachmentSchema.parse(await readJsonBody(req))
    await enforceRateLimit('issueAttachmentPerUser', user.id)
    return getJsonResponse(await prepareIssueAttachment(user, issueId, input))
})
