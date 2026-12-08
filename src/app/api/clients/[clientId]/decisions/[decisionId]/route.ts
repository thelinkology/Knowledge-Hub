import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { saveClientDecision } from '@/server/actions/decisions'
import { SaveDecisionSchema } from '@/@types/decisions/Decision'

/** Saves a change as a new version */
export const PUT = apiAuthHandler<{ clientId: string; decisionId: string }>(
    'clients.manage',
    async (req, ctx, user) => {
        const params = await ctx.params
        return getJsonResponse(
            await saveClientDecision(
                user,
                readId(params.clientId, 'client'),
                readId(params.decisionId, 'decision'),
                SaveDecisionSchema.parse(await readJsonBody(req)),
            ),
        )
    },
)
