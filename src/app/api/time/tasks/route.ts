import { apiAuthHandler } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getTimeTasks } from '@/server/actions/time'

/** The main tasks hours can be logged on, every client's */
export const GET = apiAuthHandler('time.track', async () => getJsonResponse(await getTimeTasks()))
