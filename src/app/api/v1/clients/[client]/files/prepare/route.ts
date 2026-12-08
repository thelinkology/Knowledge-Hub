import { readJsonBody } from '@/server/routes/api'
import { agentWorkspaceHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { prepareClientFileUpload } from '@/server/actions/clientFiles'
import { PrepareClientFileSchema } from '@/@types/clientFiles/ClientWorkspace'

/** Personal keys: step 1 of an upload — checks where the file goes and returns a one-time upload URL */
export const POST = agentWorkspaceHandler(async (req, _ctx, consultant, clientId) => {
    await enforceRateLimit('clientFileUploadPerUser', consultant.id)
    return getJsonResponse(
        await prepareClientFileUpload(clientId, PrepareClientFileSchema.parse(await readJsonBody(req))),
    )
})
