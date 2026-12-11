'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import IssueList from '@/components/issues/IssueList'
import ReportIssueDialog from '@/components/issues/ReportIssueDialog'
import { AddIcon } from '@/configs/icons.config'
import { getIssuePath } from '@/configs/app.config'

interface ClientIssuesTabProps {
    clientId: string
}

/** The client page's "Issues" tab: this client's issue log (the client sees the same issues) */
export default function ClientIssuesTab({ clientId }: ClientIssuesTabProps) {
    const router = useRouter()
    const [reporting, setReporting] = useState(false)

    return (
        <Card
            header={{
                content: (
                    <div>
                        <span>Issue log</span>
                        <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                            Problems this client reported (or you logged for them). The client’s people see these
                            issues, their comments and attachments.
                        </p>
                    </div>
                ),
                extra: (
                    <Button size="sm" variant="solid" icon={<AddIcon />} onClick={() => setReporting(true)}>
                        Log an issue
                    </Button>
                ),
            }}
        >
            <IssueList clientId={clientId} audience="team" onReport={() => setReporting(true)} />
            {reporting && (
                <ReportIssueDialog
                    clientId={clientId}
                    onClose={() => setReporting(false)}
                    onReported={(issue) => router.push(getIssuePath(issue.id))}
                />
            )}
        </Card>
    )
}
