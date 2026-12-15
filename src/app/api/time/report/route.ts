import { apiAuthHandler, readQuery } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getTimeReport } from '@/server/actions/time/report'
import { TimeReportQuerySchema } from '@/@types/time/TimeEntry'

/** The hours dashboard's figures for a period, client and person */
export const GET = apiAuthHandler('clients.read', async (req) =>
    getJsonResponse(await getTimeReport(TimeReportQuerySchema.parse(readQuery(req)))),
)
