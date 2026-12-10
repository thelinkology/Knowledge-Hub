import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { addTaskComment, getTaskComments } from '@/server/actions/tasks'
import { AddTaskCommentSchema } from '@/@types/tasks/ClientTask'

type Params = { clientId: string; taskId: string }

/** The task's comments, oldest first */
export const GET = apiAuthHandler<Params>('clients.read', async (_req, ctx) => {
    const params = await ctx.params
    return getJsonResponse(await getTaskComments(readId(params.clientId, 'client'), readId(params.taskId, 'task')))
})

export const POST = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await addTaskComment(
            user,
            readId(params.clientId, 'client'),
            readId(params.taskId, 'task'),
            AddTaskCommentSchema.parse(await readJsonBody(req)),
        ),
        { status: 201 },
    )
})
