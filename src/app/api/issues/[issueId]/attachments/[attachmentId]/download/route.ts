import { NextResponse } from 'next/server'
import { apiAuthHandler, readId } from '@/server/routes/api'
import { getIssueAttachmentDownload } from '@/server/actions/issues'

type Params = { issueId: string; attachmentId: string }

/** Downloads the attachment through a short-lived signed URL */
export const GET = apiAuthHandler<Params>('issues.use', async (_req, ctx, user) => {
    const params = await ctx.params
    const { url } = await getIssueAttachmentDownload(
        user,
        readId(params.issueId, 'issue'),
        readId(params.attachmentId, 'attachment'),
    )
    return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'no-store' } })
})
