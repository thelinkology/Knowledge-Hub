import { apiAuthHandler, readId, readQuery } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getClientActivity } from '@/server/actions/activity'
import { assertClientExists } from '@/server/actions/clients'
import { ActivityQuerySchema } from '@/@types/activity/Activity'

type Params = { clientId: string }

/** What happened on the client, newest first, a page at a time (?areas=task,issue&mentioned=true&before=…) */
export const GET = apiAuthHandler<Params>('clients.read', async (req, ctx, user) => {
    const clientId = readId((await ctx.params).clientId, 'client')
    await assertClientExists(clientId)
    return getJsonResponse(await getClientActivity(user, clientId, ActivityQuerySchema.parse(readQuery(req))))
})
