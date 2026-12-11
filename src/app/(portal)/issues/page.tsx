import type { Metadata } from 'next'
import IssuesClientPage from '@/components/issues/IssuesClientPage'
import { requirePagePermission } from '@/server/actions/auth'

export const metadata: Metadata = { title: 'Issues' }

/** The issue log: clients see and report their own issues; the team sees every client's */
export default async function IssuesPage() {
    await requirePagePermission('issues.use')
    return <IssuesClientPage />
}
