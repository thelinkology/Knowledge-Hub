import { apiAuthHandler } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getFavoriteAssetIds } from '@/server/actions/library/favorites'

/** The signed-in person's starred assets (ids, last starred first) */
export const GET = apiAuthHandler('library.read', async (_req, _ctx, user) =>
    getJsonResponse(await getFavoriteAssetIds(user)),
)
