import { readJsonBody } from '@/server/routes/api'
import { agentHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { importKbFile } from '@/server/actions/knowledge/kbImport'
import { ForbiddenError } from '@/@types/errors'
import { KbImportFileSchema } from '@/@types/knowledge/KbImport'

/**
 * Imports one file of a product knowledge base (scripts/import-kb.mjs). Only an administrator's personal
 * key: a Copilot Studio key, or a consultant's, is refused.
 */
export const POST = agentHandler(async (req, _ctx, agent) => {
    if (!agent.owner) {
        throw new ForbiddenError(
            'Importing needs an administrator’s personal key (made on My profile).',
            'PERSONAL_KEY_REQUIRED',
        )
    }
    return getJsonResponse(await importKbFile(agent.owner, KbImportFileSchema.parse(await readJsonBody(req))))
})
