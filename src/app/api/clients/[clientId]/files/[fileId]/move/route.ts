import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { moveClientFile } from '@/server/actions/clientFiles'
import { MoveClientFileSchema } from '@/@types/clientFiles/ClientWorkspace'

/** Moves the file to another folder of its build or the project (same name, every version kept) */
export const POST = apiAuthHandler<{ clientId: string; fileId: string }>('clients.manage', async (req, ctx, user) => {
    const params = await ctx.params
    return getJsonResponse(
        await moveClientFile(
            user,
            readId(params.clientId, 'client'),
            readId(params.fileId, 'file'),
            MoveClientFileSchema.parse(await readJsonBody(req)),
        ),
    )
})
