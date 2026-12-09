import { readJsonBody } from '@/server/routes/api'
import { agentHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { agentGetKbManifest, commitKbFilesImport } from '@/server/actions/knowledge/kbFiles'
import { ForbiddenError } from '@/@types/errors'
import { KbFilesImportSchema } from '@/@types/knowledge/KbImport'

/** Checking the uploaded files of a first import reads a few hundred files back */
export const maxDuration = 300

/**
 * Personal keys: every file of a product's knowledge base, as imported, with short-lived download links
 * (what kb_sync.py copies into a client's working folder)
 */
export const GET = agentHandler<{ product: string }>(async (req, ctx, agent) =>
    getJsonResponse(await agentGetKbManifest(agent, (await ctx.params).product, req.nextUrl.origin)),
)

/**
 * An import's step 3 (scripts/import-kb.mjs): the hub's copy becomes exactly these files. Only an
 * administrator's personal key.
 */
export const POST = agentHandler<{ product: string }>(async (req, ctx, agent) => {
    if (!agent.owner) {
        throw new ForbiddenError(
            'Importing needs an administrator’s personal key (made on My profile).',
            'PERSONAL_KEY_REQUIRED',
        )
    }
    return getJsonResponse(
        await commitKbFilesImport(
            agent.owner,
            (await ctx.params).product,
            KbFilesImportSchema.parse(await readJsonBody(req)),
        ),
    )
})
