import { apiAuthHandler, readJsonBody, readQuery } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { addTimeEntry } from '@/server/actions/time'
import { getTimeEntries } from '@/server/actions/time/report'
import { SaveTimeEntrySchema, TimeEntriesQuerySchema } from '@/@types/time/TimeEntry'

/** The team's entries for a period, client and person, the latest first, a page at a time */
export const GET = apiAuthHandler('clients.read', async (req) =>
    getJsonResponse(await getTimeEntries(TimeEntriesQuerySchema.parse(readQuery(req)))),
)

/** Logs hours for the signed-in person */
export const POST = apiAuthHandler('time.track', async (req, _ctx, user) =>
    getJsonResponse(await addTimeEntry(user, SaveTimeEntrySchema.parse(await readJsonBody(req))), { status: 201 }),
)
