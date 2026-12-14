'use client'

import Link from 'next/link'
import Card from '@/components/ui/Card'
import EmptyState from '@/components/shared/EmptyState'
import { BoardIcon, ForwardIcon, IssueIcon } from '@/configs/icons.config'
import { getClientPath, getIssuePath, workloadPath } from '@/configs/app.config'
import { formatDate } from '@/utils/dates'
import { daysBetween } from '@/utils/calendar'
import classNames from '@/utils/classNames'
import type { HomeMyWork, HomeScope, HomeWorkItem } from '@/@types/reports/Overview'

interface HomeMyWorkCardProps {
    work: HomeMyWork
    /** Whose work: the person's (assigned to them) or every client's */
    scope: HomeScope
    /** The server's today (YYYY-MM-DD) */
    today: string
    className?: string
}

const hrefOf = (item: HomeWorkItem) =>
    item.kind === 'issue' ? getIssuePath(item.id) : getClientPath(item.clientId, 'tasks')

/** "Overdue 3d", "Due today", "Due 18 Dec", or nothing */
function DueChip({ dueOn, today }: { dueOn: string | null; today: string }) {
    if (!dueOn) return null
    const days = daysBetween(today, dueOn)
    const overdue = days < 0
    return (
        <span
            className={classNames(
                'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums',
                overdue
                    ? 'bg-error-subtle text-error'
                    : days === 0
                      ? 'bg-warning-subtle text-warning'
                      : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
            )}
        >
            {overdue
                ? `Overdue ${-days}d`
                : days === 0
                  ? 'Due today'
                  : `Due ${formatDate(dueOn).replace(/ \d{4}$/, '')}`}
        </span>
    )
}

/** "Ana, Ben" or "Unassigned" (the company's list) */
const assignedTo = (names: string[]) => (names.length ? names.join(', ') : 'Unassigned')

/**
 * Home's work list, overdue first: "My work" (the tasks and issues assigned to the person across clients) or
 * "Company work" (every client's, with who each is assigned to)
 */
export default function HomeMyWorkCard({ work, scope, today, className }: HomeMyWorkCardProps) {
    const total = work.openTasks + work.openIssues
    const company = scope === 'company'
    return (
        <Card
            className={className}
            header={{
                content: (
                    <h2 className="text-base font-semibold">
                        {company ? 'Company work' : 'My work'}{' '}
                        <span className="font-normal text-gray-500 tabular-nums dark:text-gray-400">{total}</span>
                    </h2>
                ),
                extra: (
                    <Link
                        href={workloadPath}
                        className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                    >
                        Team workload <ForwardIcon aria-hidden />
                    </Link>
                ),
            }}
        >
            {work.items.length === 0 ? (
                <EmptyState
                    compact
                    icon={<BoardIcon />}
                    title={company ? 'Nothing open' : 'Nothing assigned to you'}
                    description={
                        company
                            ? 'Open tasks and issues on every client show up here, the ones due first at the top.'
                            : 'Tasks and issues assigned to you on any client show up here, the ones due first at the top.'
                    }
                />
            ) : (
                <ul className="-my-2 divide-y divide-gray-100 dark:divide-gray-700">
                    {work.items.map((item) => (
                        <li
                            key={`${item.kind}:${item.id}`}
                            className="group/row relative flex items-center gap-3 py-2.5"
                        >
                            <span
                                aria-hidden
                                className={classNames(
                                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base',
                                    item.kind === 'issue'
                                        ? 'bg-error-subtle text-error'
                                        : 'bg-primary-subtle text-primary',
                                )}
                            >
                                {item.kind === 'issue' ? <IssueIcon /> : <BoardIcon />}
                            </span>
                            <span className="min-w-0 flex-1">
                                <Link
                                    href={hrefOf(item)}
                                    className="block truncate font-semibold text-gray-900 group-hover/row:text-primary after:absolute after:inset-0 focus-visible:underline focus-visible:outline-none dark:text-gray-100"
                                >
                                    <span className="mr-1.5 text-xs font-normal text-gray-500 tabular-nums dark:text-gray-400">
                                        {item.code}
                                    </span>
                                    {item.title}
                                </Link>
                                <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                    {item.clientName} · {item.statusLabel}
                                    {item.assignees && (
                                        <span className={classNames(!item.assignees.length && 'text-warning')}>
                                            {' · '}
                                            {assignedTo(item.assignees)}
                                        </span>
                                    )}
                                </span>
                            </span>
                            <DueChip dueOn={item.dueOn} today={today} />
                        </li>
                    ))}
                </ul>
            )}
            {total > work.items.length && (
                <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                    Showing the {work.items.length} due first of {total}. The rest are on{' '}
                    <Link href={workloadPath} className="text-primary hover:underline">
                        Team workload
                    </Link>
                    .
                </p>
            )}
        </Card>
    )
}
