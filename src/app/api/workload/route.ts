import { apiAuthHandler } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getTeamWorkload } from '@/server/actions/workload'

/** Every client's open tasks and issues (and those finished lately), with who they're assigned to */
export const GET = apiAuthHandler('clients.read', async () => getJsonResponse(await getTeamWorkload()))
