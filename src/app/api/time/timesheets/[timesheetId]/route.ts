import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { decideTimesheet, getTimesheetDetail } from '@/server/actions/time/timesheets'
import { DecideTimesheetSchema } from '@/@types/time/TimeEntry'

type Params = { timesheetId: string }

/** A submitted week and the hours in it */
export const GET = apiAuthHandler<Params>('time.approve', async (_req, ctx) =>
    getJsonResponse(await getTimesheetDetail(readId((await ctx.params).timesheetId, 'timesheet'))),
)

/** Approves it, or sends it back with a note */
export const PUT = apiAuthHandler<Params>('time.approve', async (req, ctx, user) =>
    getJsonResponse(
        await decideTimesheet(
            user,
            readId((await ctx.params).timesheetId, 'timesheet'),
            DecideTimesheetSchema.parse(await readJsonBody(req)),
        ),
    ),
)
