import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { confirmClientFileUpload, getClientWorkspaceFiles } from '@/server/actions/clientFiles'
import { ConfirmClientFileSchema } from '@/@types/clientFiles/ClientWorkspace'

type Params = { clientId: string }

/** The client's builds and files */
export const GET = apiAuthHandler<Params>('clients.read', async (_req, ctx) =>
    getJsonResponse(await getClientWorkspaceFiles(readId((await ctx.params).clientId, 'client'))),
)

/** Step 2 of an upload: the server checks the stored bytes and keeps them as the file's next version */
export const POST = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const clientId = readId((await ctx.params).clientId, 'client')
    return getJsonResponse(
        await confirmClientFileUpload(user, clientId, ConfirmClientFileSchema.parse(await readJsonBody(req))),
        { status: 201 },
    )
})
