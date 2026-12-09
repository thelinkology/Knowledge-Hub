import { readJsonBody } from '@/server/routes/api'
import { agentHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { prepareKbFilesImport } from '@/server/actions/knowledge/kbFiles'
import { ForbiddenError } from '@/@types/errors'
import { KbFilesImportSchema } from '@/@types/knowledge/KbImport'

/**
 * An import's step 1 (scripts/import-kb.mjs): what would change, and where to upload the new content.
 * Changes nothing. Only an administrator's personal key.
 */
export const POST = agentHandler<{ product: string }>(async (req, ctx, agent) => {
    if (!agent.owner) {
        throw new ForbiddenError(
            'Importing needs an administrator’s personal key (made on My profile).',
            'PERSONAL_KEY_REQUIRED',
        )
    }
    return getJsonResponse(
        await prepareKbFilesImport(
            agent.owner,
            (await ctx.params).product,
            KbFilesImportSchema.parse(await readJsonBody(req)),
        ),
    )
})
