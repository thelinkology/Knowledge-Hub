import { apiAuthHandler, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { createMyApiKey, listMyApiKeys } from '@/server/actions/integrations'
import { CreatePersonalApiKeySchema } from '@/@types/integrations/ApiKey'

/** Your personal API keys (Claude Code) */
export const GET = apiAuthHandler('clients.manage', async (_req, _ctx, user) =>
    getJsonResponse(await listMyApiKeys(user)),
)

/** Makes a personal key; the result holds the key itself, shown this once */
export const POST = apiAuthHandler('clients.manage', async (req, _ctx, user) =>
    getJsonResponse(await createMyApiKey(user, CreatePersonalApiKeySchema.parse(await readJsonBody(req)))),
)
