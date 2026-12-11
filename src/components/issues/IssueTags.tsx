import Tag from '@/components/ui/Tag'
import { PriorityIcon } from '@/configs/icons.config'
import classNames from '@/utils/classNames'
import {
    issueLabelTagClass,
    issueLabelText,
    issuePriorityLabel,
    issuePriorityTextClass,
    issueStatusLabel,
    issueStatusTagClass,
    issueStatusTeamLabel,
    type IssueLabel,
    type IssuePriority,
    type IssueStatus,
} from '@/@types/issues/ClientIssue'

interface ClassProps {
    className?: string
}

export function IssueLabelTag({ label, className }: ClassProps & { label: IssueLabel }) {
    return <Tag className={classNames(issueLabelTagClass[label], className)}>{issueLabelText[label]}</Tag>
}

export function IssueLabelTags({ labels, className }: ClassProps & { labels: IssueLabel[] }) {
    if (!labels.length) return null
    return (
        <span className={classNames('inline-flex flex-wrap gap-1.5', className)}>
            {labels.map((label) => (
                <IssueLabelTag key={label} label={label} />
            ))}
        </span>
    )
}

/** The client reads "Waiting on you"; the team "Waiting on client" */
export function IssueStatusTag({
    status,
    audience,
    className,
}: ClassProps & { status: IssueStatus; audience: 'team' | 'client' }) {
    const label = (audience === 'client' ? issueStatusLabel : issueStatusTeamLabel)[status]
    return <Tag className={classNames(issueStatusTagClass[status], className)}>{label}</Tag>
}

/** A flag in the priority's colour, and its name */
export function IssuePriorityText({ priority, className }: ClassProps & { priority: IssuePriority }) {
    return (
        <span className={classNames('inline-flex items-center gap-1.5 text-sm font-semibold', className)}>
            <PriorityIcon className={classNames('text-base', issuePriorityTextClass[priority])} aria-hidden />
            <span className="text-gray-700 dark:text-gray-200">{issuePriorityLabel[priority]}</span>
        </span>
    )
}
