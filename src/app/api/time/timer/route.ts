import { apiAuthHandler, readJsonBody } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { discardTimer, getTimer, startTimer, updateTimer } from '@/server/actions/time'
import { TimerSchema } from '@/@types/time/TimeEntry'

/** The signed-in person's running timer, or null */
export const GET = apiAuthHandler('time.track', async (_req, _ctx, user) => getJsonResponse(await getTimer(user)))

/** Starts it (409 when one is running) */
export const POST = apiAuthHandler('time.track', async (req, _ctx, user) =>
    getJsonResponse(await startTimer(user, TimerSchema.parse(await readJsonBody(req))), { status: 201 }),
)

/** Changes its task, description or scope while it runs */
export const PUT = apiAuthHandler('time.track', async (req, _ctx, user) =>
    getJsonResponse(await updateTimer(user, TimerSchema.parse(await readJsonBody(req)))),
)

/** Discards it: nothing is logged */
export const DELETE = apiAuthHandler('time.track', async (_req, _ctx, user) => {
    await discardTimer(user)
    return getEmptyResponse()
})
