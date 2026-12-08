import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { restoreDecisionRevision } from '@/server/actions/decisions'

/** Restores an old version of the decision (saved as a new version; history is kept) */
export const POST = apiAuthHandler<{ clientId: string; decisionId: string; revisionId: string }>(
    'clients.manage',
    async (_req, ctx, user) => {
        const params = await ctx.params
        return getJsonResponse(
            await restoreDecisionRevision(
                user,
                readId(params.clientId, 'client'),
                readId(params.decisionId, 'decision'),
                readId(params.revisionId, 'version'),
            ),
        )
    },
)
