import Link from 'next/link'
import type { ReactNode } from 'react'
import UserAvatar from '@/components/shared/UserAvatar'
import { AttachmentIcon, CalendarIcon, FileIcon, IssueIcon, TagIcon, TimerIcon } from '@/configs/icons.config'
import navigationIcon from '@/configs/icons.config'
import { getClientPath, getIssuePath } from '@/configs/app.config'
import { formatDateTime } from '@/utils/dates'
import classNames from '@/utils/classNames'
import dayjs from 'dayjs'
import { taskStatusLabel, type TaskStatus } from '@/@types/tasks/ClientTask'
import {
    issueLabelDotClass,
    issueLabelText,
    issueStatusDotClass,
    issueStatusLabel,
    issueStatusTeamLabel,
    type IssueLabel,
    type IssueStatus,
} from '@/@types/issues/ClientIssue'
import { decisionStatusLabel, type DecisionStatus } from '@/@types/decisions/Decision'
import { buildStatusLabel, type BuildStatus } from '@/@types/clientFiles/ClientWorkspace'
import type { ActivityEntry } from '@/@types/activity/Activity'

interface ActivityItemProps {
    entry: ActivityEntry
    /** The client sees "Waiting on you"; the team "Waiting on client" */
    audience: 'team' | 'client'
}

const TASK_DOT: Record<TaskStatus, string> = {
    todo: 'bg-gray-400',
    in_progress: 'bg-primary',
    in_review: 'bg-gold',
    done: 'bg-success',
}

function Strong({ children }: { children: ReactNode }) {
    return <strong className="font-semibold text-gray-900 dark:text-gray-100">{children}</strong>
}

/** A status with its coloured dot */
function Status({ label, dot }: { label: string; dot: string }) {
    return (
        <span className="ml-0.5 font-semibold whitespace-nowrap text-gray-900 dark:text-gray-100">
            <span className={classNames('mr-1.5 inline-block h-2 w-2 rounded-full align-[0.05em]', dot)} aria-hidden />
            {label}
        </span>
    )
}

/** The thing it was about: an issue links to its page, a task to its client's task board */
function Subject({ entry }: { entry: ActivityEntry }) {
    const href =
        !entry.subjectId || entry.action === 'deleted'
            ? null
            : entry.area === 'issue'
              ? getIssuePath(entry.subjectId)
              : entry.area === 'task'
                ? getClientPath(entry.clientId, 'tasks')
                : null
    if (href) {
        return (
            <Link
                href={href}
                className="font-semibold text-gray-900 hover:text-primary hover:underline dark:text-gray-100 dark:hover:text-primary"
            >
                {entry.subjectLabel}
            </Link>
        )
    }
    return <Strong>{entry.subjectLabel}</Strong>
}

/** What happened, as words after the person's name */
function describe(entry: ActivityEntry, audience: ActivityItemProps['audience']): ReactNode {
    const d = entry.details
    const subject = <Subject entry={entry} />
    const names = d.names?.length ? <Strong>{d.names.join(', ')}</Strong> : 'someone'
    switch (entry.area) {
        case 'task':
            switch (entry.action) {
                case 'created':
                    return <>added task {subject}</>
                case 'status_changed': {
                    const to = d.to as TaskStatus
                    return (
                        <>
                            moved {subject} to <Status label={taskStatusLabel[to] ?? to} dot={TASK_DOT[to]} />
                        </>
                    )
                }
                case 'assigned':
                    return (
                        <>
                            assigned {subject} to {names}
                        </>
                    )
                case 'commented':
                    return entry.mentionsMe ? <>mentioned you on {subject}</> : <>commented on {subject}</>
                case 'deleted':
                    return <>deleted task {subject}</>
                default:
                    return <>updated {subject}</>
            }
        case 'issue':
            switch (entry.action) {
                case 'reported':
                    return <>reported {subject}</>
                case 'status_changed': {
                    const to = d.to as IssueStatus
                    const label = (audience === 'client' ? issueStatusLabel : issueStatusTeamLabel)[to] ?? to
                    return (
                        <>
                            changed {subject} status to <Status label={label} dot={issueStatusDotClass[to]} />
                        </>
                    )
                }
                case 'labels_added':
                    return (
                        <>
                            added{' '}
                            {(d.labels ?? []).map((label) => (
                                <span
                                    key={label}
                                    className="mx-0.5 inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-800 dark:bg-gray-700 dark:text-gray-100"
                                >
                                    <span
                                        className={classNames(
                                            'h-1.5 w-1.5 rounded-full',
                                            issueLabelDotClass[label as IssueLabel],
                                        )}
                                        aria-hidden
                                    />
                                    {issueLabelText[label as IssueLabel] ?? label}
                                </span>
                            ))}{' '}
                            to {subject}
                        </>
                    )
                case 'assigned':
                    return (
                        <>
                            assigned {subject} to {names}
                        </>
                    )
                case 'commented':
                    return entry.mentionsMe ? <>mentioned you on {subject}</> : <>commented on {subject}</>
                case 'attached':
                    return (
                        <>
                            attached <Strong>{d.name}</Strong> to {subject}
                        </>
                    )
                case 'deleted':
                    return <>deleted issue {subject}</>
                default:
                    return <>updated {subject}</>
            }
        case 'file':
            switch (entry.action) {
                case 'uploaded':
                    return (
                        <>
                            uploaded {subject}
                            {d.version && d.version > 1 ? ` (version ${d.version})` : ''}
                            {d.build ? (
                                <>
                                    {' '}
                                    to build <Strong>{d.build}</Strong>
                                </>
                            ) : (
                                ' to the project files'
                            )}
                        </>
                    )
                case 'moved':
                    return (
                        <>
                            moved <Strong>{d.path}</Strong> to {subject}
                        </>
                    )
                default:
                    return <>deleted {subject}</>
            }
        case 'decision':
            switch (entry.action) {
                case 'added':
                    return <>recorded decision {subject}</>
                case 'status_changed':
                    return (
                        <>
                            marked {subject} as <Strong>{decisionStatusLabel[d.to as DecisionStatus] ?? d.to}</Strong>
                        </>
                    )
                default:
                    return <>updated decision {subject}</>
            }
        case 'event':
            switch (entry.action) {
                case 'added':
                    return (
                        <>
                            added {subject} to the calendar{d.to ? ` (${dayjs(d.to).format('D MMM YYYY')})` : ''}
                        </>
                    )
                case 'deleted':
                    return <>removed {subject} from the calendar</>
                default:
                    return <>changed {subject} on the calendar</>
            }
        case 'build':
            switch (entry.action) {
                case 'started':
                    return <>started build {subject}</>
                case 'delivered':
                    return <>delivered build {subject}</>
                default:
                    return (
                        <>
                            marked build {subject} as <Strong>{buildStatusLabel[d.to as BuildStatus] ?? d.to}</Strong>
                        </>
                    )
            }
        case 'hours':
            switch (entry.action) {
                case 'added':
                    return (
                        <>
                            added <Strong>{d.title}</Strong> to the hours bucket ({entry.subjectLabel})
                        </>
                    )
                case 'deleted':
                    return (
                        <>
                            removed <Strong>{d.title}</Strong> from the hours bucket ({entry.subjectLabel})
                        </>
                    )
                default:
                    return (
                        <>
                            changed {subject} in the hours bucket to <Strong>{d.title}</Strong>
                        </>
                    )
            }
    }
}

/** The dot on the timeline: the person, or an icon for files, labels, the calendar and builds */
export function ActivityMedia({ entry }: { entry: ActivityEntry }) {
    const icon =
        entry.action === 'labels_added' ? (
            <TagIcon />
        ) : entry.action === 'attached' || entry.area === 'file' ? (
            <FileIcon />
        ) : entry.area === 'event' ? (
            <CalendarIcon />
        ) : entry.area === 'build' ? (
            navigationIcon.folder
        ) : entry.area === 'hours' ? (
            <TimerIcon />
        ) : entry.action === 'reported' ? (
            <IssueIcon />
        ) : null
    if (icon) {
        return (
            <span
                className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-base text-gray-900 dark:bg-gray-700 dark:text-gray-100"
                aria-hidden
            >
                {icon}
            </span>
        )
    }
    return <UserAvatar userId={entry.actorId ?? entry.id} name={entry.actorName ?? '?'} size={32} />
}

/**
 * One line of the activity log: "<person> <what happened> <time>", level with the avatar, and the comment itself
 * in a box under a comment. `stacked` puts the time under the name (the narrow panel beside an issue).
 */
export default function ActivityItem({ entry, audience, stacked }: ActivityItemProps & { stacked?: boolean }) {
    const time = (
        <time
            dateTime={entry.createdAt.toISOString()}
            title={formatDateTime(entry.createdAt)}
            className="text-xs font-semibold whitespace-nowrap text-gray-500 dark:text-gray-400"
        >
            {dayjs(entry.createdAt).format('h:mm A')}
        </time>
    )
    // Entries from several clients listed together (Home's "Updates for you"): which client it was
    const meta = entry.clientName ? (
        <>
            {time}
            <span className="text-xs text-gray-500 dark:text-gray-400"> · {entry.clientName}</span>
        </>
    ) : (
        time
    )
    const actor = <Strong>{entry.actorName ?? 'Former user'}</Strong>
    return (
        <div className="min-w-0 break-words">
            {stacked ? (
                <>
                    <p className="text-sm">{actor}</p>
                    <p className="mb-1">{meta}</p>
                    <p className="text-sm text-gray-600 dark:text-gray-300">{describe(entry, audience)}</p>
                </>
            ) : (
                <p className="pt-1.5 text-sm text-gray-500 dark:text-gray-400">
                    {actor} {describe(entry, audience)} <span className="ml-1">{meta}</span>
                </p>
            )}
            {entry.action === 'commented' && entry.details.excerpt && (
                <blockquote className="mt-3 rounded-2xl bg-gray-100 px-4 py-3 text-sm whitespace-pre-wrap text-gray-600 dark:bg-gray-700 dark:text-gray-200">
                    {entry.details.excerpt}
                </blockquote>
            )}
            {entry.action === 'commented' && !!entry.details.files && (
                <p className="mt-1.5 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                    <AttachmentIcon aria-hidden />
                    {entry.details.files === 1 ? 'With 1 file' : `With ${entry.details.files} files`}
                </p>
            )}
            {entry.area === 'issue' && entry.action === 'reported' && entry.details.title && (
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{entry.details.title}</p>
            )}
            {(entry.area === 'task' || entry.area === 'decision' || entry.area === 'event') &&
                entry.action !== 'commented' &&
                entry.details.title &&
                entry.details.title !== entry.subjectLabel && (
                    <p className="mt-0.5 line-clamp-2 text-sm text-gray-500 dark:text-gray-400">
                        {entry.details.title}
                    </p>
                )}
        </div>
    )
}
