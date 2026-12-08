import { readId, readJsonBody } from '@/server/routes/api'
import { agentWorkspaceHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { saveClientDecision } from '@/server/actions/decisions'
import { SaveDecisionSchema } from '@/@types/decisions/Decision'

/** Personal keys: saves a change to a decision as a new version (`expectedVersion` guards against overwrites) */
export const PUT = agentWorkspaceHandler<{ client: string; decisionId: string }>(
    async (req, ctx, consultant, clientId) => {
        const decisionId = readId((await ctx.params).decisionId, 'decision')
        return getJsonResponse(
            await saveClientDecision(
                consultant,
                clientId,
                decisionId,
                SaveDecisionSchema.parse(await readJsonBody(req)),
            ),
        )
    },
)
