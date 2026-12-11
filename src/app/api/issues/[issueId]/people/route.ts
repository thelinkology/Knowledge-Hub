import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getIssuePeople } from '@/server/actions/issues'

type Params = { issueId: string }

/** Who may be @mentioned on the issue: the team and the client's own people */
export const GET = apiAuthHandler<Params>('issues.use', async (_req, ctx, user) =>
    getJsonResponse(await getIssuePeople(user, readId((await ctx.params).issueId, 'issue'))),
)
