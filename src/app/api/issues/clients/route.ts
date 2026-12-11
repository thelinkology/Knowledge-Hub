import { apiAuthHandler } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getIssueClients } from '@/server/actions/issues'

/** The clients the person may report issues for (viewers: the clients they're assigned to) */
export const GET = apiAuthHandler('issues.use', async (_req, _ctx, user) =>
    getJsonResponse(await getIssueClients(user)),
)
