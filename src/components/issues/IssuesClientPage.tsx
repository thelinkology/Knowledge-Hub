'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import PageHeader from '@/components/shared/PageHeader'
import IssueList from './IssueList'
import ReportIssueDialog from './ReportIssueDialog'
import { AddIcon } from '@/configs/icons.config'
import { getIssuePath, homePath } from '@/configs/app.config'
import useSession from '@/utils/hooks/useSession'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'

/**
 * The issue log. A client's people see their own company's issues and report new ones; the team sees every
 * client's (with a client filter) and triages them.
 */
export default function IssuesClientPage() {
    usePageBreadcrumbs([{ label: 'Home', href: homePath }, { label: 'Issues' }])
    const router = useRouter()
    const { can } = useSession()
    const team = can('clients.manage')
    const [reporting, setReporting] = useState(false)

    return (
        <>
            <PageHeader
                eyebrow={team ? 'Workspace' : 'Support'}
                title="Issues"
                description={
                    team
                        ? 'Problems clients report, across every client. Open one to pick it up, set its status and reply. Everything here is visible to the client it belongs to.'
                        : 'Something not working as it should? Report it here and follow it until it’s fixed. Your colleagues who use the hub see your company’s issues, and so does our team.'
                }
                actions={
                    <Button variant="solid" size="sm" icon={<AddIcon />} onClick={() => setReporting(true)}>
                        Report an issue
                    </Button>
                }
            />
            <Card>
                <IssueList audience={team ? 'team' : 'client'} onReport={() => setReporting(true)} />
            </Card>
            {reporting && (
                <ReportIssueDialog
                    onClose={() => setReporting(false)}
                    onReported={(issue) => router.push(getIssuePath(issue.id))}
                />
            )}
        </>
    )
}
