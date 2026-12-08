import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { restoreInstructionsRevision } from '@/server/actions/instructions'

/** Restores an old version (saved as a new version; history is kept) */
export const POST = apiAuthHandler<{ instructionsId: string; revisionId: string }>(
    'clients.manage',
    async (_req, ctx, user) => {
        const params = await ctx.params
        return getJsonResponse(
            await restoreInstructionsRevision(
                user,
                readId(params.instructionsId, 'instructions'),
                readId(params.revisionId, 'version'),
            ),
        )
    },
)
