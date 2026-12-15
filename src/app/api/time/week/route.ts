import { apiAuthHandler, readQuery } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getTimeWeek } from '@/server/actions/time'
import { TimeWeekQuerySchema } from '@/@types/time/TimeEntry'

/** The signed-in person's own hours in a week (?start= any day of it) */
export const GET = apiAuthHandler('time.track', async (req, _ctx, user) =>
    getJsonResponse(await getTimeWeek(user, TimeWeekQuerySchema.parse(readQuery(req)).start)),
)
