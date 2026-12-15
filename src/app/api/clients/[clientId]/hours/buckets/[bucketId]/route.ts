import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { deleteHourBucket, saveHourBucket } from '@/server/actions/time/hours'
import { SaveHourBucketSchema } from '@/@types/time/TimeEntry'

type Params = { clientId: string; bucketId: string }

/** Changes a line of the bucket; answers with the bucket as it now stands */
export const PUT = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await saveHourBucket(
            user,
            readId(params.clientId, 'client'),
            readId(params.bucketId, 'bucket'),
            SaveHourBucketSchema.parse(await readJsonBody(req)),
        ),
    )
})

/** Removes a line from the bucket (the hours logged stay) */
export const DELETE = apiAuthHandler<Params>('clients.manage', async (_req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await deleteHourBucket(user, readId(params.clientId, 'client'), readId(params.bucketId, 'bucket')),
    )
})
