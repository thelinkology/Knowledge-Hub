import { apiAuthHandler, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { startViewAs, stopViewAs } from '@/server/actions/auth/viewAs'
import { ViewAsSchema } from '@/@types/auth/ViewAs'

/** Administrators: view the hub as a client account (for those clients) or an editor; read-only until stopped */
export const PUT = apiAuthHandler(null, async (req, _ctx, user) => {
    await startViewAs(user, ViewAsSchema.parse(await readJsonBody(req)))
    return getJsonResponse({ ok: true })
})

/** Back to the administrator's own view */
export const DELETE = apiAuthHandler(null, async (_req, _ctx, user) => {
    await stopViewAs(user)
    return getJsonResponse({ ok: true })
})
