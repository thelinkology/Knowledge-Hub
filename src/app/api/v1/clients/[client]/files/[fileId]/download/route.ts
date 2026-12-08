import { readId } from '@/server/routes/api'
import { agentWorkspaceHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { agentGetFileDownload } from '@/server/actions/integrations/workspace'
import { DataError } from '@/@types/errors'

/** Personal keys: a short-lived link to the current version, or `?version=N` (JSON, so no redirect to follow) */
export const GET = agentWorkspaceHandler<{ client: string; fileId: string }>(async (req, ctx, consultant, clientId) => {
    const raw = req.nextUrl.searchParams.get('version')
    const version = raw === null || raw === '' ? undefined : Number(raw)
    if (version !== undefined && !(Number.isInteger(version) && version > 0)) {
        throw new DataError('That version isn’t valid.', 'INVALID_VERSION')
    }
    const fileId = readId((await ctx.params).fileId, 'file')
    return getJsonResponse(await agentGetFileDownload(consultant, clientId, fileId, version))
})
