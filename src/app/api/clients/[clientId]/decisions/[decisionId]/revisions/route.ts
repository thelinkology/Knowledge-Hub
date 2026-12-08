import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getDecisionRevisions } from '@/server/actions/decisions'

export const GET = apiAuthHandler<{ clientId: string; decisionId: string }>('clients.read', async (_req, ctx) => {
    const params = await ctx.params
    return getJsonResponse(
        await getDecisionRevisions(readId(params.clientId, 'client'), readId(params.decisionId, 'decision')),
    )
})
