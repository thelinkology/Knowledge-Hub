import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { revokeMyApiKey } from '@/server/actions/integrations'

/** Revokes one of your personal keys */
export const DELETE = apiAuthHandler<{ keyId: string }>('clients.manage', async (_req, ctx, user) =>
    getJsonResponse(await revokeMyApiKey(user, readId((await ctx.params).keyId, 'API key'))),
)
