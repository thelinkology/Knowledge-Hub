import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getInstructionsRevisions } from '@/server/actions/instructions'

export const GET = apiAuthHandler<{ instructionsId: string }>('clients.read', async (_req, ctx) =>
    getJsonResponse(await getInstructionsRevisions(readId((await ctx.params).instructionsId, 'instructions'))),
)
