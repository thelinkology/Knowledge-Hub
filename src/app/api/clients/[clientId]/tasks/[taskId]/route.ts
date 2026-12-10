import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { deleteClientTask, saveClientTask } from '@/server/actions/tasks'
import { SaveTaskSchema } from '@/@types/tasks/ClientTask'

type Params = { clientId: string; taskId: string }

/** Saves a change to the task (fields and assignees) */
export const PUT = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await saveClientTask(
            user,
            readId(params.clientId, 'client'),
            readId(params.taskId, 'task'),
            SaveTaskSchema.parse(await readJsonBody(req)),
        ),
    )
})

/** Deletes the task and its comments */
export const DELETE = apiAuthHandler<Params>('clients.manage', async (_req, ctx, user) => {
    const params = await ctx.params
    await deleteClientTask(user, readId(params.clientId, 'client'), readId(params.taskId, 'task'))
    return getEmptyResponse()
})
