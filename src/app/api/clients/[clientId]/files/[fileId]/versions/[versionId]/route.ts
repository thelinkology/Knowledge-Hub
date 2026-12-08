import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { restoreClientFileVersion } from '@/server/actions/clientFiles'

/** Makes an earlier version current again (as a new version; history is kept) */
export const POST = apiAuthHandler<{ clientId: string; fileId: string; versionId: string }>(
    'clients.manage',
    async (_req, ctx, user) => {
        const params = await ctx.params
        return getJsonResponse(
            await restoreClientFileVersion(
                user,
                readId(params.clientId, 'client'),
                readId(params.fileId, 'file'),
                readId(params.versionId, 'version'),
            ),
        )
    },
)
