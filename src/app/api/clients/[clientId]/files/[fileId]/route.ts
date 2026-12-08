import { apiAuthHandler, readId } from '@/server/routes/api'
import { getEmptyResponse } from '@/server/utils/response'
import { deleteClientFile } from '@/server/actions/clientFiles'

/** Deletes a file (it can be brought back); `?permanent=1` removes every version's bytes for good */
export const DELETE = apiAuthHandler<{ clientId: string; fileId: string }>('clients.manage', async (req, ctx, user) => {
    const params = await ctx.params
    await deleteClientFile(
        user,
        readId(params.clientId, 'client'),
        readId(params.fileId, 'file'),
        req.nextUrl.searchParams.get('permanent') === '1',
    )
    return getEmptyResponse()
})
