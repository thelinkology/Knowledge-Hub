'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import IssueList from '@/components/issues/IssueList'
import ReportIssueDialog from '@/components/issues/ReportIssueDialog'
import { AddIcon, ForwardIcon } from '@/configs/icons.config'
import { getIssuePath, issuesPath } from '@/configs/app.config'

/**
 * Home for a client's people: their own clients' open issues (the issue log, open by default; the server keeps
 * it to their clients) and "Report an issue", which opens the new issue so screenshots can be added
 */
export default function HomeOpenIssuesCard({ className }: { className?: string }) {
    const router = useRouter()
    const [reporting, setReporting] = useState(false)

    return (
        <Card
            className={className}
            header={{
                content: <h2 className="text-base font-semibold">Your open issues</h2>,
                extra: (
                    <div className="flex items-center gap-3">
                        <Link
                            href={issuesPath}
                            className="hidden items-center gap-1 text-sm text-primary hover:underline sm:inline-flex"
                        >
                            All issues <ForwardIcon aria-hidden />
                        </Link>
                        <Button size="sm" variant="solid" icon={<AddIcon />} onClick={() => setReporting(true)}>
                            Report an issue
                        </Button>
                    </div>
                ),
            }}
        >
            <IssueList audience="client" onReport={() => setReporting(true)} />
            {reporting && (
                <ReportIssueDialog
                    onClose={() => setReporting(false)}
                    onReported={(issue) => router.push(getIssuePath(issue.id))}
                />
            )}
        </Card>
    )
}
