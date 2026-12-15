import { apiAuthHandler, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { stopTimer } from '@/server/actions/time'
import { StopTimerSchema } from '@/@types/time/TimeEntry'

/** Stops the timer and logs its time; answers with the entry */
export const POST = apiAuthHandler('time.track', async (req, _ctx, user) =>
    getJsonResponse(await stopTimer(user, StopTimerSchema.parse(await readJsonBody(req))), { status: 201 }),
)
