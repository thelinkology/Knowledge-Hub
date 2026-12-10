import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { moveAsset } from '@/server/actions/library'
import { MoveAssetSchema } from '@/@types/library/Asset'

/** Files the asset in another folder ('' = the top level) */
export const PUT = apiAuthHandler<{ assetId: string }>('knowledge.manage', async (req, ctx, user) => {
    const assetId = readId((await ctx.params).assetId, 'asset')
    return getJsonResponse(await moveAsset(user, assetId, MoveAssetSchema.parse(await readJsonBody(req))))
})
