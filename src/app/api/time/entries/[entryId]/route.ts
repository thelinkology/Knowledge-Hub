import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { deleteTimeEntry, updateTimeEntry } from '@/server/actions/time'
import { SaveTimeEntrySchema } from '@/@types/time/TimeEntry'

type Params = { entryId: string }

/** Changes an entry: the person's own, or any for an administrator */
export const PUT = apiAuthHandler<Params>('time.track', async (req, ctx, user) =>
    getJsonResponse(
        await updateTimeEntry(
            user,
            readId((await ctx.params).entryId, 'time entry'),
            SaveTimeEntrySchema.parse(await readJsonBody(req)),
        ),
    ),
)

export const DELETE = apiAuthHandler<Params>('time.track', async (_req, ctx, user) => {
    await deleteTimeEntry(user, readId((await ctx.params).entryId, 'time entry'))
    return getEmptyResponse()
})
