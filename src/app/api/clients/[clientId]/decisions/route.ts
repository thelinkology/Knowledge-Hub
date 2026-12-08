import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getClientDecisions, saveClientDecision } from '@/server/actions/decisions'
import { SaveDecisionSchema } from '@/@types/decisions/Decision'

type Params = { clientId: string }

/** The client's decision log, in number order */
export const GET = apiAuthHandler<Params>('clients.read', async (_req, ctx) =>
    getJsonResponse(await getClientDecisions(readId((await ctx.params).clientId, 'client'))),
)

/** Adds a decision; it takes the client's next number (D-001, D-002 …) */
export const POST = apiAuthHandler<Params>('clients.manage', async (req, ctx, user) => {
    const clientId = readId((await ctx.params).clientId, 'client')
    return getJsonResponse(
        await saveClientDecision(user, clientId, null, SaveDecisionSchema.parse(await readJsonBody(req))),
        { status: 201 },
    )
})
