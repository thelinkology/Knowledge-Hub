import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { moveClientTask } from '@/server/actions/tasks'
import { MoveTaskSchema } from '@/@types/tasks/ClientTask'

/** Moves the task to a column and place; answers with the whole board */
export const POST = apiAuthHandler<{ clientId: string; taskId: string }>('clients.manage', async (req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await moveClientTask(
            user,
            readId(params.clientId, 'client'),
            readId(params.taskId, 'task'),
            MoveTaskSchema.parse(await readJsonBody(req)),
        ),
    )
})
