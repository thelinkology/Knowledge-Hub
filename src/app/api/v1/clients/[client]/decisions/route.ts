import { readJsonBody } from '@/server/routes/api'
import { agentWorkspaceHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { getClientDecisions, saveClientDecision } from '@/server/actions/decisions'
import { SaveDecisionSchema } from '@/@types/decisions/Decision'

/** Personal keys: the client's decision log */
export const GET = agentWorkspaceHandler(async (_req, _ctx, _consultant, clientId) =>
    getJsonResponse(await getClientDecisions(clientId)),
)

/** Personal keys: records a decision (it gets the next D-number) */
export const POST = agentWorkspaceHandler(async (req, _ctx, consultant, clientId) =>
    getJsonResponse(
        await saveClientDecision(consultant, clientId, null, SaveDecisionSchema.parse(await readJsonBody(req))),
    ),
)
