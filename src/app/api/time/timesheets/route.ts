import { apiAuthHandler, readJsonBody, readQuery } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { getTimesheets, submitTimesheet, withdrawTimesheet } from '@/server/actions/time/timesheets'
import { TimesheetsQuerySchema, TimesheetWeekSchema } from '@/@types/time/TimeEntry'

/** The team's submitted weeks with a status, a page at a time (approvers) */
export const GET = apiAuthHandler('time.approve', async (req) =>
    getJsonResponse(await getTimesheets(TimesheetsQuerySchema.parse(readQuery(req)))),
)

/** Submits the signed-in person's week for approval */
export const POST = apiAuthHandler('time.track', async (req, _ctx, user) =>
    getJsonResponse(await submitTimesheet(user, TimesheetWeekSchema.parse(await readJsonBody(req)).start), {
        status: 201,
    }),
)

/** Withdraws the signed-in person's week (?start= any day of it) while it waits for approval */
export const DELETE = apiAuthHandler('time.track', async (req, _ctx, user) => {
    await withdrawTimesheet(user, TimesheetWeekSchema.parse(readQuery(req)).start)
    return getEmptyResponse()
})
