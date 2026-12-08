import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getClientFileVersions } from '@/server/actions/clientFiles'

export const GET = apiAuthHandler<{ clientId: string; fileId: string }>('clients.read', async (_req, ctx) => {
    const params = await ctx.params
    return getJsonResponse(
        await getClientFileVersions(readId(params.clientId, 'client'), readId(params.fileId, 'file')),
    )
})
