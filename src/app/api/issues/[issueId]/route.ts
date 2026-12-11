import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { deleteIssue, getIssue, updateIssue } from '@/server/actions/issues'
import { UpdateIssueSchema } from '@/@types/issues/ClientIssue'

type Params = { issueId: string }

export const GET = apiAuthHandler<Params>('issues.use', async (_req, ctx, user) =>
    getJsonResponse(await getIssue(user, readId((await ctx.params).issueId, 'issue'))),
)

/** Saves a change: the team changes anything, the reporter the title, description, labels and priority */
export const PUT = apiAuthHandler<Params>('issues.use', async (req, ctx, user) => {
    const issueId = readId((await ctx.params).issueId, 'issue')
    return getJsonResponse(await updateIssue(user, issueId, UpdateIssueSchema.parse(await readJsonBody(req))))
})

/** Deletes the issue with its comments and attachments (the team) */
export const DELETE = apiAuthHandler<Params>('clients.manage', async (_req, ctx, user) => {
    await deleteIssue(user, readId((await ctx.params).issueId, 'issue'))
    return getEmptyResponse()
})
