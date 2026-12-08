import { readJsonBody } from '@/server/routes/api'
import { agentWorkspaceHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { confirmClientFileUpload } from '@/server/actions/clientFiles'
import { agentListWorkspaceFiles } from '@/server/actions/integrations/workspace'
import { ConfirmClientFileSchema } from '@/@types/clientFiles/ClientWorkspace'

/** Personal keys: the client's builds and files in use */
export const GET = agentWorkspaceHandler(async (_req, _ctx, _consultant, clientId) =>
    getJsonResponse(await agentListWorkspaceFiles(clientId)),
)

/** Personal keys: step 2 of an upload — checks the uploaded bytes and keeps them as the file's next version */
export const POST = agentWorkspaceHandler(async (req, _ctx, consultant, clientId) =>
    getJsonResponse(
        await confirmClientFileUpload(consultant, clientId, ConfirmClientFileSchema.parse(await readJsonBody(req))),
    ),
)
