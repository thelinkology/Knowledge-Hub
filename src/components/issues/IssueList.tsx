'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import Table from '@/components/ui/Table'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Segment from '@/components/ui/Segment'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import AvatarStack from '@/components/shared/AvatarStack'
import { IssueLabelTags, IssuePriorityText, IssueStatusTag } from './IssueTags'
import { AddIcon, AttachmentIcon, CommentIcon, IssueIcon, SearchIcon } from '@/configs/icons.config'
import { getIssuePath } from '@/configs/app.config'
import { useSWRIssueClients, useSWRIssues } from '@/services/issues'
import useDebouncedValue from '@/utils/hooks/useDebouncedValue'
import useUrlChoice from '@/utils/hooks/useUrlChoice'
import { fromNow, formatDateTime } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import { isOverdue } from '@/utils/issues'
import classNames from '@/utils/classNames'
import dayjs from 'dayjs'
import { ISSUE_VIEWS, type IssueView } from '@/@types/issues/ClientIssue'

const { THead, TBody, Tr, Th, Td } = Table

interface IssueListProps {
    /** One client's issues (the client page); otherwise every client the person may read, with a client filter */
    clientId?: string
    audience: 'team' | 'client'
    /** Opens the report dialog */
    onReport: () => void
}

/** "Waiting" is said from the reader's side: the client is the one waited on */
const viewsFor = (audience: 'team' | 'client'): { value: IssueView; label: string }[] => [
    { value: 'open', label: 'Open' },
    { value: 'waiting', label: audience === 'client' ? 'Waiting on you' : 'Waiting on client' },
    { value: 'in_progress', label: 'In progress' },
    { value: 'resolved', label: 'Resolved' },
    { value: 'all', label: 'All' },
]

const VIEW_CHOICES = ISSUE_VIEWS

/**
 * The issue log as a table: search, open / resolved / all (kept in the URL: `?state=resolved`), and (across
 * clients) a client filter
 */
export default function IssueList({ clientId, audience, onReport }: IssueListProps) {
    const id = useId()
    const [view, setView] = useUrlChoice<IssueView>('state', VIEW_CHOICES, 'open')
    const [text, setText] = useState('')
    const [pickedClient, setPickedClient] = useState('')
    const q = useDebouncedValue(text.trim(), 300)
    const clients = useSWRIssueClients()
    const showClientFilter = !clientId && (clients.data?.length ?? 0) > 1
    const issues = useSWRIssues({ clientId: clientId ?? (pickedClient || undefined), view, q: q || undefined })
    const clientOptions = [
        { value: '', label: 'All clients' },
        ...(clients.data ?? []).map((c) => ({ value: c.id, label: c.name })),
    ]
    const today = dayjs().format('YYYY-MM-DD')
    const filtered = !!q || !!pickedClient || view !== 'open'

    return (
        <div>
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="w-full lg:w-72">
                    <label htmlFor={`${id}-search`} className="sr-only">
                        Search issues
                    </label>
                    <Input
                        id={`${id}-search`}
                        size="sm"
                        type="search"
                        prefix={<SearchIcon className="text-lg text-gray-400" />}
                        placeholder="Search by title or number"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                    />
                </div>
                {showClientFilter && (
                    <div className="w-full lg:w-56">
                        <Select
                            size="sm"
                            aria-label="Client"
                            options={clientOptions}
                            value={clientOptions.find((o) => o.value === pickedClient)}
                            onChange={(option) => setPickedClient(option?.value ?? '')}
                        />
                    </div>
                )}
                <Segment
                    size="sm"
                    value={view}
                    onChange={(value) => typeof value === 'string' && value && setView(value as IssueView)}
                    aria-label="Show"
                    className="lg:ml-auto"
                >
                    {viewsFor(audience).map((v) => (
                        <Segment.Item key={v.value} value={v.value} type="button">
                            {v.label}
                        </Segment.Item>
                    ))}
                </Segment>
            </div>

            {issues.error && !issues.data ? (
                <ErrorState
                    title="Couldn’t load the issues"
                    message={`${tryGetErrorMessage(issues.error)} Check your connection and try again.`}
                    onRetry={() => void issues.mutate()}
                />
            ) : !issues.data ? (
                <Loading loading message="Loading the issues…" />
            ) : issues.data.length === 0 ? (
                <EmptyState
                    icon={<IssueIcon />}
                    title={filtered ? 'No issues match' : 'No open issues'}
                    description={
                        filtered
                            ? 'Try other words, another client, or All.'
                            : audience === 'client'
                              ? 'Something not working as it should? Report it and the team will pick it up.'
                              : 'Issues the client (or the team) reports appear here.'
                    }
                    action={
                        <Button size="sm" variant="solid" icon={<AddIcon />} onClick={onReport}>
                            Report an issue
                        </Button>
                    }
                />
            ) : (
                <div className={classNames('overflow-x-auto', issues.isValidating && 'opacity-80 transition-opacity')}>
                    <Table hoverable>
                        <THead>
                            <Tr>
                                <Th>Issue</Th>
                                {!clientId && <Th>Client</Th>}
                                <Th>Status</Th>
                                <Th>Priority</Th>
                                <Th>Assigned</Th>
                                <Th>Updated</Th>
                            </Tr>
                        </THead>
                        <TBody>
                            {issues.data.map((issue) => {
                                const overdue = isOverdue(issue.dueOn, issue.resolvedAt !== null, today)
                                return (
                                    <Tr key={issue.id}>
                                        <Td className="min-w-72">
                                            <div className="flex flex-col gap-1">
                                                <Link
                                                    href={getIssuePath(issue.id)}
                                                    className="font-semibold text-gray-900 hover:text-primary hover:underline dark:text-gray-100"
                                                >
                                                    <span className="mr-2 text-xs font-semibold text-gray-500">
                                                        {issue.code}
                                                    </span>
                                                    {issue.title}
                                                </Link>
                                                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                                                    <IssueLabelTags labels={issue.labels} />
                                                    {issue.commentCount > 0 && (
                                                        <span className="inline-flex items-center gap-1">
                                                            <CommentIcon aria-hidden /> {issue.commentCount}
                                                            <span className="sr-only">comments</span>
                                                        </span>
                                                    )}
                                                    {issue.attachmentCount > 0 && (
                                                        <span className="inline-flex items-center gap-1">
                                                            <AttachmentIcon aria-hidden /> {issue.attachmentCount}
                                                            <span className="sr-only">attachments</span>
                                                        </span>
                                                    )}
                                                    {issue.dueOn && (
                                                        <span
                                                            className={classNames(
                                                                overdue && 'font-semibold text-error',
                                                            )}
                                                        >
                                                            Due {dayjs(issue.dueOn).format('D MMM')}
                                                            {overdue && ' (overdue)'}
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                        </Td>
                                        {!clientId && <Td className="whitespace-nowrap">{issue.clientName}</Td>}
                                        <Td>
                                            <IssueStatusTag status={issue.status} audience={audience} />
                                        </Td>
                                        <Td>
                                            <IssuePriorityText priority={issue.priority} />
                                        </Td>
                                        <Td>
                                            {issue.assignees.length ? (
                                                <AvatarStack people={issue.assignees} size={26} />
                                            ) : (
                                                <span className="text-sm text-gray-500">
                                                    {issue.status === 'open' ? 'Not picked up yet' : '—'}
                                                </span>
                                            )}
                                        </Td>
                                        <Td className="whitespace-nowrap">
                                            <span title={formatDateTime(issue.updatedAt)}>
                                                {fromNow(issue.updatedAt)}
                                            </span>
                                        </Td>
                                    </Tr>
                                )
                            })}
                        </TBody>
                    </Table>
                    <p className="mt-3 text-xs text-gray-500">
                        {issues.data.length.toLocaleString()} issue{issues.data.length === 1 ? '' : 's'}
                    </p>
                </div>
            )}
        </div>
    )
}
