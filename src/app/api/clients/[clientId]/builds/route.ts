import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { createBuild } from '@/server/actions/clientFiles'
import { CreateBuildSchema } from '@/@types/clientFiles/ClientWorkspace'

/** Starts a numbered build (v01, v02 …) in the client's folder */
export const POST = apiAuthHandler<{ clientId: string }>('clients.manage', async (req, ctx, user) => {
    const clientId = readId((await ctx.params).clientId, 'client')
    return getJsonResponse(await createBuild(user, clientId, CreateBuildSchema.parse(await readJsonBody(req))), {
        status: 201,
    })
})
