'use client'

import { Fragment, useId, useState } from 'react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Table from '@/components/ui/Table'
import Tag from '@/components/ui/Tag'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import MarkdownContent from '@/components/shared/MarkdownContent'
import VersionHistoryDialog from '@/components/shared/VersionHistoryDialog'
import DecisionDialog from '@/components/clients/workspace/DecisionDialog'
import navigationIcon, { AddIcon, DownloadIcon, EditIcon, HistoryIcon, NextIcon } from '@/configs/icons.config'
import { useSWRClientFiles } from '@/services/clientFiles'
import { apiRestoreDecisionRevision, useSWRDecisionRevisions, useSWRDecisions } from '@/services/decisions'
import { composeDecisionLogMarkdown } from '@/utils/decisionLog'
import { formatDate } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import classNames from '@/utils/classNames'
import { decisionStatusLabel, decisionStatusTagClass, type ClientDecision } from '@/@types/decisions/Decision'

const { THead, TBody, Tr, Th, Td } = Table

interface ClientDecisionsTabProps {
    client: { id: string; name: string }
}

/** A source longer than this may be cut off in its column: it shows in full under the details */
const CLAMPED_SOURCE = 80

/** Downloads text as a file (the decision log export) */
function downloadText(fileName: string, text: string) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.click()
    URL.revokeObjectURL(url)
}

/**
 * The client page's "Decision log" tab: one running log per client (ID, decision, who, date, source), which
 * build manifests link to. Every change is a version that can be restored; decisions are withdrawn or
 * superseded, never deleted.
 */
export default function ClientDecisionsTab({ client }: ClientDecisionsTabProps) {
    const id = useId()
    const { can } = useSession()
    const canManage = can('clients.manage')
    const decisions = useSWRDecisions(client.id)
    const files = useSWRClientFiles(client.id)
    const [editing, setEditing] = useState<ClientDecision | 'new' | null>(null)
    /** The decisions whose details are unfolded */
    const [open, setOpen] = useState<string[]>([])
    const [history, setHistory] = useState<ClientDecision | null>(null)
    const revisions = useSWRDecisionRevisions(client.id, history?.id ?? null)
    const builds = files.data?.builds ?? []

    if (decisions.error && !decisions.data) {
        return (
            <ErrorState
                title="Couldn’t load the decision log"
                message={`${tryGetErrorMessage(decisions.error)} Check your connection and try again.`}
                onRetry={() => void decisions.mutate()}
            />
        )
    }
    if (!decisions.data) return <Loading loading message="Loading the decision log…" />
    const list = decisions.data

    const toggle = (decisionId: string) =>
        setOpen((current) =>
            current.includes(decisionId) ? current.filter((o) => o !== decisionId) : [...current, decisionId],
        )

    const exportLog = () =>
        downloadText(
            'decision_log.md',
            composeDecisionLogMarkdown(
                client.name,
                list.map((d) => ({ ...d, status: decisionStatusLabel[d.status] })),
                new Date().toISOString().slice(0, 10),
            ),
        )

    const addButton = canManage && (
        <Button size="sm" variant="solid" icon={<AddIcon />} onClick={() => setEditing('new')}>
            Add decision
        </Button>
    )

    return (
        <>
            <Card
                bodyClass="p-0"
                header={{
                    className: 'gap-3 max-sm:flex-col max-sm:items-start',
                    content: (
                        <div>
                            <h4>Decision log</h4>
                            <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                                What was decided, by whom, when and where. Every change is kept as a version you can
                                restore. Use placeholders, not personal email addresses, for the client’s people.
                            </p>
                        </div>
                    ),
                    extra: (
                        <span className="flex gap-2">
                            {list.length > 0 && (
                                <Button size="sm" icon={<DownloadIcon />} onClick={exportLog}>
                                    Export
                                </Button>
                            )}
                            {addButton}
                        </span>
                    ),
                }}
            >
                {list.length === 0 ? (
                    <EmptyState
                        icon={navigationIcon.decisions}
                        title="No decisions yet"
                        description="Record each decision from intake, review calls and change lists (C1, C2 …) here, so builds and agents work from the agreed answers."
                        action={addButton}
                    />
                ) : (
                    <div className="overflow-x-auto rounded-b-2xl">
                        <Table hoverable>
                            <THead>
                                <Tr>
                                    <Th>Decision</Th>
                                    <Th>Status</Th>
                                    <Th>Decided</Th>
                                    <Th>Source</Th>
                                    <Th>Version</Th>
                                    <Th>
                                        <span className="sr-only">Actions</span>
                                    </Th>
                                </Tr>
                            </THead>
                            <TBody>
                                {list.map((d) => {
                                    const inactive = d.status === 'withdrawn' || d.status === 'superseded'
                                    const unfolded = open.includes(d.id)
                                    const detailsId = `${id}-${d.id}`
                                    return (
                                        <Fragment key={d.id}>
                                            <Tr className="align-top">
                                                <Td className="min-w-80">
                                                    <div className="flex gap-4">
                                                        <span className="w-12 shrink-0 text-sm leading-6 text-gray-500 dark:text-gray-400">
                                                            {d.code}
                                                        </span>
                                                        <div className="min-w-0">
                                                            <p
                                                                className={classNames(
                                                                    'max-w-3xl font-medium text-gray-900 dark:text-gray-100',
                                                                    inactive &&
                                                                        'text-gray-500 line-through dark:text-gray-400',
                                                                )}
                                                            >
                                                                {d.title}
                                                            </p>
                                                            {(d.buildTag || d.details) && (
                                                                <p className="mt-1 flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
                                                                    {d.buildTag && <span>Build {d.buildTag}</span>}
                                                                    {d.details && (
                                                                        <button
                                                                            type="button"
                                                                            aria-expanded={unfolded}
                                                                            aria-controls={detailsId}
                                                                            aria-label={`Details of ${d.code}`}
                                                                            onClick={() => toggle(d.id)}
                                                                            className="inline-flex items-center gap-0.5 rounded font-medium text-primary hover:underline"
                                                                        >
                                                                            <NextIcon
                                                                                aria-hidden
                                                                                className={classNames(
                                                                                    'text-sm motion-safe:transition-transform',
                                                                                    unfolded && 'rotate-90',
                                                                                )}
                                                                            />
                                                                            Details
                                                                        </button>
                                                                    )}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </Td>
                                                <Td>
                                                    <Tag className={decisionStatusTagClass[d.status]}>
                                                        {decisionStatusLabel[d.status]}
                                                    </Tag>
                                                </Td>
                                                <Td className="text-sm">
                                                    <p className="whitespace-nowrap text-gray-700 tabular-nums dark:text-gray-200">
                                                        {formatDate(d.decidedOn)}
                                                    </p>
                                                    {d.decidedBy && (
                                                        <p className="text-gray-500 dark:text-gray-400">
                                                            {d.decidedBy}
                                                        </p>
                                                    )}
                                                </Td>
                                                <Td className="text-sm">
                                                    <p
                                                        className="line-clamp-2 max-w-xs min-w-48 text-gray-500 dark:text-gray-400"
                                                        title={d.source || undefined}
                                                    >
                                                        {d.source || '—'}
                                                    </p>
                                                </Td>
                                                <Td className="text-sm whitespace-nowrap text-gray-500 tabular-nums dark:text-gray-400">
                                                    v{d.version}
                                                </Td>
                                                <Td className="py-3">
                                                    <span className="flex justify-end gap-1">
                                                        <Button
                                                            size="xs"
                                                            variant="plain"
                                                            icon={<HistoryIcon />}
                                                            aria-label={`History of ${d.code}`}
                                                            title="History"
                                                            onClick={() => setHistory(d)}
                                                        />
                                                        {canManage && (
                                                            <Button
                                                                size="xs"
                                                                variant="plain"
                                                                icon={<EditIcon />}
                                                                aria-label={`Edit ${d.code}`}
                                                                title="Edit"
                                                                onClick={() => setEditing(d)}
                                                            />
                                                        )}
                                                    </span>
                                                </Td>
                                            </Tr>
                                            {unfolded && (
                                                <Tr id={detailsId} className="bg-gray-50 dark:bg-gray-900">
                                                    <Td colSpan={6}>
                                                        <div className="max-w-[75vw] rounded-xl border border-gray-200 bg-white px-5 py-4 sm:ml-16 sm:max-w-4xl dark:border-gray-700 dark:bg-gray-800">
                                                            <MarkdownContent className="prose-sm" lineBreaks>
                                                                {d.details}
                                                            </MarkdownContent>
                                                            {d.source.length > CLAMPED_SOURCE && (
                                                                <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                                                                    Source: {d.source}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </Td>
                                                </Tr>
                                            )}
                                        </Fragment>
                                    )
                                })}
                            </TBody>
                        </Table>
                    </div>
                )}
            </Card>

            {editing && (
                <DecisionDialog
                    clientId={client.id}
                    builds={builds}
                    decision={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={() => void decisions.mutate()}
                />
            )}
            {history && (
                <VersionHistoryDialog
                    isOpen
                    onClose={() => setHistory(null)}
                    title={`History of ${history.code}`}
                    versions={revisions.data}
                    loading={revisions.isLoading}
                    error={revisions.error}
                    onRetry={() => void revisions.mutate()}
                    currentVersion={history.version}
                    describe={(r) => decisionStatusLabel[r.status]}
                    renderVersion={(r) => (
                        <div className="space-y-3 text-sm">
                            <h6>{r.title}</h6>
                            <dl className="grid grid-cols-[100px_1fr] gap-y-1">
                                <dt className="text-gray-500 dark:text-gray-400">Status</dt>
                                <dd>{decisionStatusLabel[r.status]}</dd>
                                <dt className="text-gray-500 dark:text-gray-400">Who</dt>
                                <dd>{r.decidedBy || '—'}</dd>
                                <dt className="text-gray-500 dark:text-gray-400">Date</dt>
                                <dd>{formatDate(r.decidedOn)}</dd>
                                <dt className="text-gray-500 dark:text-gray-400">Source</dt>
                                <dd>{r.source || '—'}</dd>
                            </dl>
                            {r.details && <MarkdownContent lineBreaks>{r.details}</MarkdownContent>}
                        </div>
                    )}
                    onRestore={
                        canManage
                            ? async (r) => {
                                  const restored = await apiRestoreDecisionRevision(client.id, history.id, r.id)
                                  setHistory(restored)
                                  void revisions.mutate()
                                  void decisions.mutate()
                              }
                            : undefined
                    }
                />
            )}
        </>
    )
}
