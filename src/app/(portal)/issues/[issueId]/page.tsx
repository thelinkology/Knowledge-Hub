import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import IssueSWRProvider from '@/components/issues/IssueSWRProvider'
import IssueClientPage from '@/components/issues/IssueClientPage'
import { getIssue } from '@/server/actions/issues'
import { requirePagePermission } from '@/server/actions/auth'
import { isNotFound } from '@/server/utils/errors'
import { isUuid } from '@/utils/ids'

export const metadata: Metadata = { title: 'Issue' }

interface IssuePageProps {
    params: Promise<{ issueId: string }>
}

/** One issue: its details, comments, attachments and history (only for people who may read its client) */
export default async function IssuePage({ params }: IssuePageProps) {
    const user = await requirePagePermission('issues.use')
    const { issueId } = await params
    if (!isUuid(issueId)) notFound()

    let issue
    try {
        issue = await getIssue(user, issueId)
    } catch (error) {
        if (isNotFound(error)) notFound()
        throw error
    }

    return (
        <IssueSWRProvider issueId={issueId} issue={issue}>
            <IssueClientPage issueId={issueId} />
        </IssueSWRProvider>
    )
}
