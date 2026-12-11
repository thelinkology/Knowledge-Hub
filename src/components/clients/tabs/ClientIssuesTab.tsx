'use client'

import { useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSWRConfig } from 'swr'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { toastSuccess } from '@/components/ui/toast/toast'
import IssueList from '@/components/issues/IssueList'
import ReportIssueDialog from '@/components/issues/ReportIssueDialog'
import { AddIcon } from '@/configs/icons.config'
import { getIssuePath } from '@/configs/app.config'
import { isIssueListKey } from '@/services/issues'
import type { ClientIssue } from '@/@types/issues/ClientIssue'

interface ClientIssuesTabProps {
    clientId: string
}

/**
 * The client page's "Issues" tab: this client's issue log (the client sees the same issues). Logging an issue
 * stays on the tab, so several can be logged in a row; the toast links to the new one.
 */
export default function ClientIssuesTab({ clientId }: ClientIssuesTabProps) {
    const router = useRouter()
    const { mutate } = useSWRConfig()
    const [reporting, setReporting] = useState(false)

    const onReported = () => {
        setReporting(false)
        void mutate(isIssueListKey)
    }

    const notifyReported = (issue: ClientIssue) => {
        const href = getIssuePath(issue.id)
        // Toasts render outside the app's router: open the issue with this page's router (new tab: the browser's)
        const open = (e: MouseEvent<HTMLAnchorElement>) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            router.push(href)
        }
        void toastSuccess(
            <>
                {issue.code} logged.{' '}
                <Link href={href} onClick={open} className="font-semibold text-primary underline">
                    Open {issue.code}
                </Link>
            </>,
            // Long enough to reach the link
            { duration: 8000 },
        )
    }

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
                    onReported={onReported}
                    notifyReported={notifyReported}
                />
            )}
        </Card>
    )
}
