import { readJsonBody } from '@/server/routes/api'
import { agentWorkspaceHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { createBuild } from '@/server/actions/clientFiles'
import { CreateBuildSchema } from '@/@types/clientFiles/ClientWorkspace'

/** Personal keys: starts a build (empty tag = the next number) */
export const POST = agentWorkspaceHandler(async (req, _ctx, consultant, clientId) =>
    getJsonResponse(await createBuild(consultant, clientId, CreateBuildSchema.parse(await readJsonBody(req)))),
)
