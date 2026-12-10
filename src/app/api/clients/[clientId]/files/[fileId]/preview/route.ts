import { apiAuthHandler, readId } from '@/server/routes/api'
import { getClientFilePreview } from '@/server/actions/clientFiles'
import { getJsonResponse } from '@/server/utils/response'

/** The current version's text, for the preview dialog (Markdown, HTML or plain text) */
export const GET = apiAuthHandler<{ clientId: string; fileId: string }>('clients.read', async (_req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await getClientFilePreview(user, readId(params.clientId, 'client'), readId(params.fileId, 'file')),
    )
})
