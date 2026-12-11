import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { createClientEvent, getClientCalendar } from '@/server/actions/events'
import { SaveEventSchema } from '@/@types/calendar/ClientEvent'

type Params = { clientId: string }

/** The client's events, and the due dates of its tasks and issues */
export const GET = apiAuthHandler<Params>('clients.read', async (_req, ctx) =>
    getJsonResponse(await getClientCalendar(readId((await ctx.params).clientId, 'client'))),
)

export const POST = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const clientId = readId((await ctx.params).clientId, 'client')
    return getJsonResponse(await createClientEvent(user, clientId, SaveEventSchema.parse(await readJsonBody(req))), {
        status: 201,
    })
})
