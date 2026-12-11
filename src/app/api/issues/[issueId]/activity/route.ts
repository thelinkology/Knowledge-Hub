import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getIssueActivity } from '@/server/actions/issues'

type Params = { issueId: string }

/** The issue's history, newest first */
export const GET = apiAuthHandler<Params>('issues.use', async (_req, ctx, user) =>
    getJsonResponse(await getIssueActivity(user, readId((await ctx.params).issueId, 'issue'))),
)
