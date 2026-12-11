import { apiAuthHandler, readJsonBody, readQuery } from '@/server/routes/api'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { getJsonResponse } from '@/server/utils/response'
import { getIssues, reportIssue } from '@/server/actions/issues'
import { IssuesQuerySchema, ReportIssueSchema } from '@/@types/issues/ClientIssue'

/** The issues of the clients the person may read (viewers: their own clients'), newest change first */
export const GET = apiAuthHandler('issues.use', async (req, _ctx, user) =>
    getJsonResponse(await getIssues(user, IssuesQuerySchema.parse(readQuery(req)))),
)

/** Reports an issue; it takes the client's next number (ISS-001, ISS-002 …) */
export const POST = apiAuthHandler('issues.use', async (req, _ctx, user) => {
    const input = ReportIssueSchema.parse(await readJsonBody(req))
    await enforceRateLimit('issueReportPerUser', user.id)
    return getJsonResponse(await reportIssue(user, input), { status: 201 })
})
