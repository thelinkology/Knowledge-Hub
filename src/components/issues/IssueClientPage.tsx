'use client'

import { useId, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import MarkdownContent from '@/components/shared/MarkdownContent'
import AvatarStack from '@/components/shared/AvatarStack'
import CommentThread from '@/components/shared/CommentThread'
import ActivityTimeline from '@/components/activity/ActivityTimeline'
import IssueAttachments from './IssueAttachments'
import { IssueLabelTags, IssuePriorityText, IssueStatusTag } from './IssueTags'
import {
    AssigneeIcon,
    CalendarIcon,
    DeleteIcon,
    EditIcon,
    PeopleIcon,
    PriorityIcon,
    StatusIcon,
    TagIcon,
} from '@/configs/icons.config'
import { getClientPath, issuesPath } from '@/configs/app.config'
import {
    apiAddIssueComment,
    apiDeleteIssue,
    apiDeleteIssueAttachment,
    apiDeleteIssueComment,
    getIssueAttachmentDownloadHref,
    uploadIssueAttachment,
    apiUpdateIssue,
    useSWRIssueActivity,
    useSWRIssueComments,
    useSWRIssuePeople,
} from '@/services/issues'
import { useSWRPeople } from '@/services/clients'
import { useIssueStore } from '@/stores/IssueStores'
import useSession from '@/utils/hooks/useSession'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import { useMutedCanvas } from '@/utils/hooks/usePageCanvas'
import { formatDate } from '@/utils/dates'
import { isOverdue } from '@/utils/issues'
import { tryGetErrorMessage } from '@/utils/errors'
import classNames from '@/utils/classNames'
import {
    ISSUE_LABELS,
    ISSUE_PRIORITIES,
    ISSUE_STATUSES,
    issueLabelText,
    issuePriorityLabel,
    issueStatusTeamLabel,
    MAX_COMMENT_FILES,
    MAX_ISSUE_ATTACHMENT_BYTES,
    type ClientIssue,
    type UpdateIssueInput,
} from '@/@types/issues/ClientIssue'
import type { Option } from '@/@types/common'

interface IssueClientPageProps {
    issueId: string
}

const CARD =
    'rounded-2xl border border-gray-200 bg-white shadow-xs dark:border-gray-800 dark:bg-gray-900 print:border-0 print:shadow-none'

const STATUS_OPTIONS = ISSUE_STATUSES.map((s) => ({ value: s, label: issueStatusTeamLabel[s] }))
const PRIORITY_OPTIONS = ISSUE_PRIORITIES.map((p) => ({ value: p, label: issuePriorityLabel[p] }))
const LABEL_OPTIONS = ISSUE_LABELS.map((l) => ({ value: l, label: issueLabelText[l] }))

/** One issue, opened */
export default function IssueClientPage({ issueId }: IssueClientPageProps) {
    const issue = useIssueStore(issueId, (s) => s.data)
    const error = useIssueStore(issueId, (s) => s.error)
    const refresh = useIssueStore(issueId, (s) => s.refresh)
    const { can } = useSession()
    useMutedCanvas()

    usePageBreadcrumbs([
        { label: 'Issues', href: issuesPath },
        ...(issue && can('clients.read')
            ? [{ label: issue.clientName, href: getClientPath(issue.clientId, 'issues') }]
            : issue
              ? [{ label: issue.clientName }]
              : []),
        { label: issue?.code ?? 'Issue' },
    ])

    if (!issue)
        return error ? (
            <ErrorState message={error} onRetry={() => void refresh()} />
        ) : (
            <Loading loading message="Opening the issue…" />
        )
    return <IssueView issue={issue} />
}

/** A labelled field: icon and label on the left, the value (or its control) on the right */
function Field({
    icon,
    label,
    htmlFor,
    children,
}: {
    icon: ReactNode
    label: string
    htmlFor?: string
    children: ReactNode
}) {
    const Label = htmlFor ? 'label' : 'span'
    return (
        <div className="grid min-h-10 grid-cols-[140px_minmax(0,1fr)] items-center gap-3">
            <Label
                htmlFor={htmlFor}
                className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100"
            >
                <span aria-hidden className="text-lg text-gray-500 dark:text-gray-400">
                    {icon}
                </span>
                {label}
            </Label>
            <div className="min-w-0 text-sm">{children}</div>
        </div>
    )
}

const portal = typeof document === 'undefined' ? undefined : document.body
const selectPortal = {
    menuPortalTarget: portal,
    menuPosition: 'fixed' as const,
    styles: { menuPortal: (base: object) => ({ ...base, zIndex: 60 }) },
}

function IssueView({ issue }: { issue: ClientIssue }) {
    const id = useId()
    const router = useRouter()
    const { user, can } = useSession()
    const team = can('clients.manage')
    const isReporter = issue.reporter?.id === user?.id
    const canEdit = team || isReporter
    const audience = team ? 'team' : 'client'
    const setData = useIssueStore(issue.id, (s) => s.setData)
    const refresh = useIssueStore(issue.id, (s) => s.refresh)
    const activity = useSWRIssueActivity(issue.id)
    const comments = useSWRIssueComments(issue.id)
    const mentionable = useSWRIssuePeople(issue.id)
    const teamPeople = useSWRPeople(team)
    const [saving, setSaving] = useState<string | null>(null)
    const [editing, setEditing] = useState(false)
    const [draft, setDraft] = useState({ title: issue.title, description: issue.description })
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)

    const people = [...(mentionable.data?.team ?? []), ...(mentionable.data?.client ?? [])]
    const assigneeOptions: Option[] = (teamPeople.data ?? []).map((p) => ({ value: p.id, label: p.name }))
    for (const a of issue.assignees) {
        if (!assigneeOptions.some((o) => o.value === a.id)) assigneeOptions.push({ value: a.id, label: a.name })
    }
    const overdue = isOverdue(issue.dueOn, issue.resolvedAt !== null, dayjs().format('YYYY-MM-DD'))

    /** Anything else on the page that counts or lists what changed */
    const changed = () => {
        void activity.mutate()
        void refresh()
    }

    const save = async (input: UpdateIssueInput, what: string) => {
        setSaving(what)
        try {
            setData(await apiUpdateIssue(issue.id, input))
            void activity.mutate()
            toastSuccess(`${what} saved.`)
            return true
        } catch (failure) {
            toastError(`The ${what.toLowerCase()} couldn’t be saved.`, failure)
            return false
        } finally {
            setSaving(null)
        }
    }

    const saveText = async () => {
        if (await save({ title: draft.title, description: draft.description }, 'Issue')) setEditing(false)
    }

    const remove = async () => {
        setDeleting(true)
        try {
            await apiDeleteIssue(issue.id)
            toastSuccess(`${issue.code} deleted.`)
            router.push(issuesPath)
        } catch (failure) {
            toastError('The issue couldn’t be deleted.', failure)
            setDeleting(false)
        }
    }

    return (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
            <article className={classNames(CARD, 'min-w-0 p-5 sm:p-8')} aria-labelledby={`${id}-title`}>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-200">
                        #{issue.code}
                    </span>
                    <span className="text-sm text-gray-500 dark:text-gray-400">{issue.clientName}</span>
                    <span className="no-print ml-auto flex gap-1">
                        {canEdit && !editing && (
                            <Button
                                size="xs"
                                variant="plain"
                                icon={<EditIcon />}
                                onClick={() => {
                                    setDraft({ title: issue.title, description: issue.description })
                                    setEditing(true)
                                }}
                            >
                                Edit
                            </Button>
                        )}
                        {team && (
                            <Button
                                size="xs"
                                variant="plain"
                                icon={<DeleteIcon />}
                                aria-label={`Delete ${issue.code}`}
                                title="Delete"
                                onClick={() => setConfirmDelete(true)}
                            />
                        )}
                    </span>
                </div>

                {editing ? (
                    <div className="mb-6">
                        <label htmlFor={`${id}-title-input`} className="sr-only">
                            Title
                        </label>
                        <Input
                            id={`${id}-title-input`}
                            value={draft.title}
                            maxLength={200}
                            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                            className="text-xl font-bold"
                        />
                    </div>
                ) : (
                    <h1 id={`${id}-title`} className="mb-6 text-2xl leading-tight font-bold md:text-3xl">
                        {issue.title}
                    </h1>
                )}

                <div className="grid gap-x-10 gap-y-3 md:grid-cols-2">
                    <Field icon={<TagIcon />} label="Label" htmlFor={canEdit ? `${id}-labels` : undefined}>
                        {canEdit ? (
                            <Select<Option, true>
                                inputId={`${id}-labels`}
                                size="sm"
                                isMulti
                                isDisabled={saving === 'Labels'}
                                options={LABEL_OPTIONS}
                                placeholder="No labels"
                                value={LABEL_OPTIONS.filter((o) => issue.labels.includes(o.value))}
                                onChange={(options) =>
                                    void save(
                                        { labels: options.map((o) => o.value) as ClientIssue['labels'] },
                                        'Labels',
                                    )
                                }
                                {...selectPortal}
                            />
                        ) : issue.labels.length ? (
                            <IssueLabelTags labels={issue.labels} />
                        ) : (
                            <span className="text-gray-500">None</span>
                        )}
                    </Field>
                    <Field icon={<AssigneeIcon />} label="Assigned to" htmlFor={team ? `${id}-assignees` : undefined}>
                        {team ? (
                            <Select<Option, true>
                                inputId={`${id}-assignees`}
                                size="sm"
                                isMulti
                                isDisabled={saving === 'Assignees'}
                                isLoading={teamPeople.isLoading}
                                options={assigneeOptions}
                                placeholder="Nobody yet"
                                value={assigneeOptions.filter((o) => issue.assignees.some((a) => a.id === o.value))}
                                onChange={(options) =>
                                    void save({ assigneeIds: options.map((o) => o.value) }, 'Assignees')
                                }
                                {...selectPortal}
                            />
                        ) : issue.assignees.length ? (
                            <span className="flex items-center gap-2">
                                <AvatarStack people={issue.assignees} size={28} />
                                <span className="truncate text-gray-700 dark:text-gray-200">
                                    {issue.assignees.map((a) => a.name).join(', ')}
                                </span>
                            </span>
                        ) : (
                            <span className="text-gray-500">Not picked up yet</span>
                        )}
                    </Field>
                    <Field icon={<StatusIcon />} label="Status" htmlFor={team ? `${id}-status` : undefined}>
                        {team ? (
                            <Select
                                inputId={`${id}-status`}
                                size="sm"
                                isSearchable={false}
                                isDisabled={saving === 'Status'}
                                options={STATUS_OPTIONS}
                                value={STATUS_OPTIONS.find((o) => o.value === issue.status)}
                                onChange={(option) =>
                                    option &&
                                    option.value !== issue.status &&
                                    void save({ status: option.value }, 'Status')
                                }
                                {...selectPortal}
                            />
                        ) : (
                            <IssueStatusTag status={issue.status} audience={audience} />
                        )}
                    </Field>
                    <Field icon={<CalendarIcon />} label="Due date" htmlFor={team ? `${id}-due` : undefined}>
                        {team ? (
                            <Input
                                id={`${id}-due`}
                                size="sm"
                                type="date"
                                disabled={saving === 'Due date'}
                                value={issue.dueOn ?? ''}
                                onChange={(e) => void save({ dueOn: e.target.value || null }, 'Due date')}
                            />
                        ) : (
                            <span
                                className={classNames(
                                    'font-semibold',
                                    overdue ? 'text-error' : 'text-gray-700 dark:text-gray-200',
                                )}
                            >
                                {issue.dueOn ? dayjs(issue.dueOn).format('D MMMM YYYY') : 'Not set'}
                                {overdue && ' (overdue)'}
                            </span>
                        )}
                    </Field>
                    <Field icon={<PriorityIcon />} label="Priority" htmlFor={canEdit ? `${id}-priority` : undefined}>
                        {canEdit ? (
                            <Select
                                inputId={`${id}-priority`}
                                size="sm"
                                isSearchable={false}
                                isDisabled={saving === 'Priority'}
                                options={PRIORITY_OPTIONS}
                                value={PRIORITY_OPTIONS.find((o) => o.value === issue.priority)}
                                onChange={(option) =>
                                    option &&
                                    option.value !== issue.priority &&
                                    void save({ priority: option.value }, 'Priority')
                                }
                                {...selectPortal}
                            />
                        ) : (
                            <IssuePriorityText priority={issue.priority} />
                        )}
                    </Field>
                    <Field icon={<PeopleIcon />} label="Reported by">
                        <span className="text-gray-700 dark:text-gray-200">
                            {issue.reporter?.name ?? 'Former user'}, {formatDate(issue.createdAt)}
                        </span>
                    </Field>
                </div>

                <section className="mt-8" aria-labelledby={`${id}-description`}>
                    <h2 id={`${id}-description`} className="mb-3 text-lg font-bold">
                        Description
                    </h2>
                    {editing ? (
                        <>
                            <label htmlFor={`${id}-description-input`} className="sr-only">
                                Description
                            </label>
                            <Input
                                id={`${id}-description-input`}
                                textArea
                                rows={10}
                                maxLength={20000}
                                value={draft.description}
                                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                            />
                            <div className="mt-3 flex justify-end gap-2">
                                <Button size="sm" onClick={() => setEditing(false)} disabled={saving === 'Issue'}>
                                    Cancel
                                </Button>
                                <Button
                                    size="sm"
                                    variant="solid"
                                    loading={saving === 'Issue'}
                                    disabled={
                                        draft.title.trim().length < 3 ||
                                        (draft.title === issue.title && draft.description === issue.description)
                                    }
                                    onClick={() => void saveText()}
                                >
                                    Save changes
                                </Button>
                            </div>
                        </>
                    ) : issue.description.trim() ? (
                        <MarkdownContent className="text-gray-600 dark:text-gray-300" images="internal">
                            {issue.description}
                        </MarkdownContent>
                    ) : (
                        <p className="text-sm text-gray-500 dark:text-gray-400">No details yet.</p>
                    )}
                </section>

                <IssueAttachments issueId={issue.id} onChanged={changed} />

                <div className="no-print mt-8">
                    <CommentThread
                        heading="Comments"
                        files={{ maxFiles: MAX_COMMENT_FILES, maxBytes: MAX_ISSUE_ATTACHMENT_BYTES }}
                        comments={comments.data?.map((comment) => ({
                            ...comment,
                            files: comment.attachments.map((file) => ({
                                id: file.id,
                                fileName: file.fileName,
                                sizeBytes: file.sizeBytes,
                                href: getIssueAttachmentDownloadHref(issue.id, file.id),
                                previewUrl: file.previewUrl,
                            })),
                        }))}
                        error={comments.error}
                        onRetry={() => void comments.mutate()}
                        canComment
                        people={people}
                        onSend={async (body, files) => {
                            // The files go up first (each checked by the server), then the comment claims them
                            const uploaded: string[] = []
                            try {
                                for (const file of files) {
                                    uploaded.push(
                                        (await uploadIssueAttachment(issue.id, file, { forComment: true })).id,
                                    )
                                }
                                const added = await apiAddIssueComment(issue.id, { body, attachmentIds: uploaded })
                                await comments.mutate((current) => [...(current ?? []), added], { revalidate: false })
                            } catch (failure) {
                                // Nothing half-sent is left behind on the issue
                                await Promise.allSettled(
                                    uploaded.map((fileId) => apiDeleteIssueAttachment(issue.id, fileId)),
                                )
                                throw failure
                            }
                            changed()
                        }}
                        onRemove={async (comment) => {
                            await apiDeleteIssueComment(issue.id, comment.id)
                            await comments.mutate((current) => current?.filter((c) => c.id !== comment.id), {
                                revalidate: false,
                            })
                            changed()
                        }}
                    />
                </div>
            </article>

            <aside
                className={classNames(CARD, 'no-print p-5 sm:p-6 xl:sticky xl:top-20')}
                aria-labelledby={`${id}-activity`}
            >
                <h2 id={`${id}-activity`} className="mb-5 text-lg font-bold">
                    Activity
                </h2>
                {activity.error && !activity.data ? (
                    <ErrorState message={tryGetErrorMessage(activity.error)} onRetry={() => void activity.mutate()} />
                ) : !activity.data ? (
                    <Loading loading message="Loading the activity…" />
                ) : activity.data.length === 0 ? (
                    <p className="text-sm text-gray-500 dark:text-gray-400">Nothing has happened yet.</p>
                ) : (
                    <div className="max-h-[calc(100vh-12rem)] overflow-y-auto pr-1">
                        <ActivityTimeline entries={activity.data} audience={audience} stacked />
                    </div>
                )}
            </aside>

            <ConfirmDialog
                isOpen={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                type="danger"
                title={`Delete ${issue.code}?`}
                confirmText="Delete permanently"
                loading={deleting}
                onConfirm={() => void remove()}
            >
                The issue, its comments and attachments are deleted for good, for the team and the client. To keep a
                record instead, set it to Closed.
            </ConfirmDialog>
        </div>
    )
}
