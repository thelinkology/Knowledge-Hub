import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { prepareClientFileUpload } from '@/server/actions/clientFiles'
import { PrepareClientFileSchema } from '@/@types/clientFiles/ClientWorkspace'

/** Step 1 of an upload: checks where the file goes and returns a one-time upload URL */
export const POST = apiAuthHandler<{ clientId: string }>('clients.manage', async (req, ctx, user) => {
    await enforceRateLimit('clientFileUploadPerUser', user.id)
    const clientId = readId((await ctx.params).clientId, 'client')
    return getJsonResponse(
        await prepareClientFileUpload(clientId, PrepareClientFileSchema.parse(await readJsonBody(req))),
    )
})
