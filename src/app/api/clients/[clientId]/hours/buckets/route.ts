import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { saveHourBucket } from '@/server/actions/time/hours'
import { SaveHourBucketSchema } from '@/@types/time/TimeEntry'

/** Adds hours to the client's bucket; answers with the bucket as it now stands */
export const POST = apiAuthHandler<{ clientId: string }>('clients.manage', async (req, ctx, user) => {
    const clientId = readId((await ctx.params).clientId, 'client')
    const input = SaveHourBucketSchema.parse(await readJsonBody(req))
    return getJsonResponse(await saveHourBucket(user, clientId, null, input), { status: 201 })
})
