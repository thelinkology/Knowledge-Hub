import { apiAuthHandler } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getMyUpdates } from '@/server/actions/activity'

/**
 * Home's "Updates for you": the latest activity that mentions you or is about an issue you reported or are
 * assigned to, newest first (a client's people: only what is shared with them, on their own clients)
 */
export const GET = apiAuthHandler('issues.use', async (_req, _ctx, user) => getJsonResponse(await getMyUpdates(user)))
