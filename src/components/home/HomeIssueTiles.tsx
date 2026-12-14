'use client'

import Link from 'next/link'
import StatTile from '@/components/shared/StatTile'
import { ApproveIcon, ClockIcon, IssueIcon, WarningIcon } from '@/configs/icons.config'
import { issuesPath } from '@/configs/app.config'
import { RESOLVED_WINDOW_DAYS } from '@/utils/home'
import type { HomeIssueCounts } from '@/@types/reports/Overview'

/** A client account's home: their issues by status, each tile opening the Issues page on that view */
export default function HomeIssueTiles({ counts }: { counts: HomeIssueCounts }) {
    return (
        <section aria-label="Your issues" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <TileLink href={issuesPath}>
                <StatTile label="Open issues" tone="blue" value={counts.open} icon={<IssueIcon />} />
            </TileLink>
            <TileLink href={`${issuesPath}?state=waiting`}>
                <StatTile
                    label="Waiting on you"
                    tone={counts.waiting ? 'amber' : undefined}
                    value={counts.waiting}
                    hint={counts.waiting ? 'The team needs something from you' : 'Nothing needed from you'}
                    icon={<WarningIcon />}
                />
            </TileLink>
            <TileLink href={`${issuesPath}?state=in_progress`}>
                <StatTile label="In progress" tone="violet" value={counts.inProgress} icon={<ClockIcon />} />
            </TileLink>
            <TileLink href={`${issuesPath}?state=resolved`}>
                <StatTile
                    label="Resolved"
                    tone="green"
                    value={counts.resolvedRecently}
                    hint={`In the last ${RESOLVED_WINDOW_DAYS} days`}
                    icon={<ApproveIcon />}
                />
            </TileLink>
        </section>
    )
}

/** A stat tile that opens a page */
export function TileLink({ href, children }: { href: string; children: React.ReactNode }) {
    return (
        <Link
            href={href}
            className="block rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0 [&>div]:h-full"
        >
            {children}
        </Link>
    )
}
