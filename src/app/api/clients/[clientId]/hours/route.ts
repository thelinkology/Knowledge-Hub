import { apiAuthHandler, readId } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getClientHoursDetail } from '@/server/actions/time/hours'

/** The client's hours bucket: its lines and what is used */
export const GET = apiAuthHandler<{ clientId: string }>('clients.read', async (_req, ctx) =>
    getJsonResponse(await getClientHoursDetail(readId((await ctx.params).clientId, 'client'))),
)
