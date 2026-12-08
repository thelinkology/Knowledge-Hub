import { readId, readJsonBody } from '@/server/routes/api'
import { agentWorkspaceHandler } from '@/server/routes/api/agent'
import { getJsonResponse } from '@/server/utils/response'
import { updateBuild } from '@/server/actions/clientFiles'
import { UpdateBuildSchema } from '@/@types/clientFiles/ClientWorkspace'

/** Personal keys: changes a build's summary or status (delivered freezes it) */
export const PATCH = agentWorkspaceHandler<{ client: string; buildId: string }>(
    async (req, ctx, consultant, clientId) => {
        const buildId = readId((await ctx.params).buildId, 'build')
        return getJsonResponse(
            await updateBuild(consultant, clientId, buildId, UpdateBuildSchema.parse(await readJsonBody(req))),
        )
    },
)
