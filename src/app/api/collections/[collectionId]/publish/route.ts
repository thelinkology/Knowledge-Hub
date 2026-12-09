import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { publishCollection } from '@/server/actions/knowledge'

/** "Publish all" (administrators): the collection and every draft article in it that passes the checklist */
export const POST = apiAuthHandler<{ collectionId: string }>('settings.manage', async (_req, ctx, user) =>
    getJsonResponse(await publishCollection(user, readId((await ctx.params).collectionId, 'collection'))),
)
