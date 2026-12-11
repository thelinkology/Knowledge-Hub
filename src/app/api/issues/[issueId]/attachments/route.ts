import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { confirmIssueAttachment, getIssueAttachments } from '@/server/actions/issues'
import { ConfirmIssueAttachmentSchema } from '@/@types/issues/ClientIssue'

type Params = { issueId: string }

export const GET = apiAuthHandler<Params>('issues.use', async (_req, ctx, user) =>
    getJsonResponse(await getIssueAttachments(user, readId((await ctx.params).issueId, 'issue'))),
)

/** Step 2 of an upload: the server reads the bytes back, checks them and keeps the attachment */
export const POST = apiAuthHandler<Params>('issues.use', async (req, ctx, user) => {
    const issueId = readId((await ctx.params).issueId, 'issue')
    const input = ConfirmIssueAttachmentSchema.parse(await readJsonBody(req))
    return getJsonResponse(await confirmIssueAttachment(user, issueId, input), { status: 201 })
})
