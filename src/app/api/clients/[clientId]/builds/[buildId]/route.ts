import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { deleteBuild, updateBuild } from '@/server/actions/clientFiles'
import { UpdateBuildSchema } from '@/@types/clientFiles/ClientWorkspace'

type Params = { clientId: string; buildId: string }

export const PUT = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await updateBuild(
            user,
            readId(params.clientId, 'client'),
            readId(params.buildId, 'build'),
            UpdateBuildSchema.parse(await readJsonBody(req)),
        ),
    )
})

/** Deletes a build in progress with its files. Can't be undone. */
export const DELETE = apiAuthHandler<Params>('clients.manage', async (_req, ctx, user) => {
    const params = await ctx.params
    await deleteBuild(user, readId(params.clientId, 'client'), readId(params.buildId, 'build'))
    return getEmptyResponse()
})
