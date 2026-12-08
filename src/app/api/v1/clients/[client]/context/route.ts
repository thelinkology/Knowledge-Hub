import { readQuery } from '@/server/routes/api'
import { agentWorkspaceHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { agentGetWorkspaceContext } from '@/server/actions/integrations/workspace'
import { AgentContextQuerySchema } from '@/@types/integrations/AgentApi'

/** Personal keys: what a build session starts from (instructions, builds, files, decision log) as Markdown */
export const GET = agentWorkspaceHandler(async (req, _ctx, _consultant, clientId) =>
    getJsonResponse(
        await agentGetWorkspaceContext(clientId, AgentContextQuerySchema.parse(readQuery(req)), req.nextUrl.origin),
    ),
)
