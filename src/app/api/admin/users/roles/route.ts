import { apiAuthHandler } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getRoleSummaries } from '@/server/actions/users'

/** For each role: how many people have it, and the first few of them */
export const GET = apiAuthHandler('users.manage', async () => getJsonResponse(await getRoleSummaries()))
