import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { setAssetFavorite } from '@/server/actions/library/favorites'

/** Stars the asset for the signed-in person; returns their favorites */
export const PUT = apiAuthHandler<{ assetId: string }>('library.read', async (_req, ctx, user) =>
    getJsonResponse(await setAssetFavorite(user, readId((await ctx.params).assetId, 'asset'), true)),
)

/** Unstars it */
export const DELETE = apiAuthHandler<{ assetId: string }>('library.read', async (_req, ctx, user) =>
    getJsonResponse(await setAssetFavorite(user, readId((await ctx.params).assetId, 'asset'), false)),
)
