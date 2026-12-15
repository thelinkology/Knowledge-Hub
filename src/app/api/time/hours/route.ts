import { apiAuthHandler } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getClientHours } from '@/server/actions/time/hours'

/** Every client's hours bucket and what is used of it, all time */
export const GET = apiAuthHandler('clients.read', async () => getJsonResponse(await getClientHours()))
