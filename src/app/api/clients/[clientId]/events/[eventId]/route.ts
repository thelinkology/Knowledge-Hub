import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { deleteClientEvent, updateClientEvent } from '@/server/actions/events'
import { SaveEventSchema } from '@/@types/calendar/ClientEvent'

type Params = { clientId: string; eventId: string }

export const PUT = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await updateClientEvent(
            user,
            readId(params.clientId, 'client'),
            readId(params.eventId, 'event'),
            SaveEventSchema.parse(await readJsonBody(req)),
        ),
    )
})

/** Deletes the event (every occurrence of a repeating one) */
export const DELETE = apiAuthHandler<Params>('clients.manage', async (_req, ctx, user) => {
    const params = await ctx.params
    await deleteClientEvent(user, readId(params.clientId, 'client'), readId(params.eventId, 'event'))
    return getEmptyResponse()
})
