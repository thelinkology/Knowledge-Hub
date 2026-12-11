import type { Metadata } from 'next'
import IssuesSWRProvider from '@/components/issues/IssuesSWRProvider'
import IssuesClientPage from '@/components/issues/IssuesClientPage'
import { getIssueClients, getIssues } from '@/server/actions/issues'
import { requirePagePermission } from '@/server/actions/auth'
import { IssuesQuerySchema } from '@/@types/issues/ClientIssue'

export const metadata: Metadata = { title: 'Issues' }

/** The issue log: clients see and report their own issues; the team sees every client's */
export default async function IssuesPage() {
    const user = await requirePagePermission('issues.use')
    // The list's starting view (open, no search, every client), as GET /api/issues?view=open gives it
    const [issues, clients] = await Promise.all([
        getIssues(user, IssuesQuerySchema.parse({ view: 'open' })),
        getIssueClients(user),
    ])
    return (
        <IssuesSWRProvider issues={issues} clients={clients}>
            <IssuesClientPage />
        </IssuesSWRProvider>
    )
}
