import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getClientTasks, saveClientTask } from '@/server/actions/tasks'
import { SaveTaskSchema } from '@/@types/tasks/ClientTask'

type Params = { clientId: string }

/** Every task on the client's board */
export const GET = apiAuthHandler<Params>('clients.read', async (_req, ctx) =>
    getJsonResponse(await getClientTasks(readId((await ctx.params).clientId, 'client'))),
)

/** Adds a task; it takes the client's next number (T-001, T-002 …) */
export const POST = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const clientId = readId((await ctx.params).clientId, 'client')
    return getJsonResponse(await saveClientTask(user, clientId, null, SaveTaskSchema.parse(await readJsonBody(req))), {
        status: 201,
    })
})
