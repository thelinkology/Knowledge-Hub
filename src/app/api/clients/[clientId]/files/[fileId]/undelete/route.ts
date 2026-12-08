import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { undeleteClientFile } from '@/server/actions/clientFiles'

/** Brings a deleted file back */
export const POST = apiAuthHandler<{ clientId: string; fileId: string }>('clients.manage', async (_req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await undeleteClientFile(user, readId(params.clientId, 'client'), readId(params.fileId, 'file')),
    )
})
