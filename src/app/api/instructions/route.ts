import { apiAuthHandler, readJsonBody, readQuery } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getInstructionsLayers, saveInstructions } from '@/server/actions/instructions'
import { InstructionsQuerySchema, SaveInstructionsSchema } from '@/@types/instructions/AgentInstructions'

/** ?productId=&clientId= → the general instructions and, with clientId, the client's additional instructions */
export const GET = apiAuthHandler('clients.read', async (req) =>
    getJsonResponse(await getInstructionsLayers(InstructionsQuerySchema.parse(readQuery(req)))),
)

/** Saves one layer as a new version (general: administrators only; the action checks) */
export const PUT = apiAuthHandler('clients.manage', async (req, _ctx, user) =>
    getJsonResponse(await saveInstructions(user, SaveInstructionsSchema.parse(await readJsonBody(req)))),
)
