import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { getJsonResponse } from '@/server/utils/response'
import { addIssueComment, getIssueComments } from '@/server/actions/issues'
import { AddIssueCommentSchema } from '@/@types/issues/ClientIssue'

type Params = { issueId: string }

/** The issue's comments, oldest first */
export const GET = apiAuthHandler<Params>('issues.use', async (_req, ctx, user) =>
    getJsonResponse(await getIssueComments(user, readId((await ctx.params).issueId, 'issue'))),
)

export const POST = apiAuthHandler<Params>('issues.use', async (req, ctx, user) => {
    const issueId = readId((await ctx.params).issueId, 'issue')
    const input = AddIssueCommentSchema.parse(await readJsonBody(req))
    await enforceRateLimit('issueCommentPerUser', user.id)
    return getJsonResponse(await addIssueComment(user, issueId, input), { status: 201 })
})
