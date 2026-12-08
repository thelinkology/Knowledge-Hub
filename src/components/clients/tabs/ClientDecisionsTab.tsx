'use client'

import { useState } from 'react'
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
import navigationIcon, { AddIcon, DownloadIcon, EditIcon, HistoryIcon } from '@/configs/icons.config'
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
    const { can } = useSession()
    const canManage = can('clients.manage')
    const decisions = useSWRDecisions(client.id)
    const files = useSWRClientFiles(client.id)
    const [editing, setEditing] = useState<ClientDecision | 'new' | null>(null)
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
                    content: (
                        <div>
                            <span>Decision log</span>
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
                    <div className="overflow-x-auto">
                        <Table hoverable>
                            <THead>
                                <Tr>
                                    <Th>ID</Th>
                                    <Th>Decision</Th>
                                    <Th>Status</Th>
                                    <Th>Who</Th>
                                    <Th>Date</Th>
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
                                    return (
                                        <Tr key={d.id} className={classNames(inactive && 'opacity-60')}>
                                            <Td className="whitespace-nowrap font-semibold">{d.code}</Td>
                                            <Td className="min-w-72">
                                                <span className={classNames(inactive && 'line-through')}>
                                                    {d.title}
                                                </span>
                                                {d.buildTag && (
                                                    <span className="ml-2 text-xs text-gray-500">
                                                        Build {d.buildTag}
                                                    </span>
                                                )}
                                                {d.details && (
                                                    <details className="mt-1">
                                                        <summary className="cursor-pointer text-xs text-primary">
                                                            Details
                                                        </summary>
                                                        <div className="mt-2 text-sm">
                                                            <MarkdownContent>{d.details}</MarkdownContent>
                                                        </div>
                                                    </details>
                                                )}
                                            </Td>
                                            <Td>
                                                <Tag className={decisionStatusTagClass[d.status]}>
                                                    {decisionStatusLabel[d.status]}
                                                </Tag>
                                            </Td>
                                            <Td>{d.decidedBy || '—'}</Td>
                                            <Td className="whitespace-nowrap">{formatDate(d.decidedOn)}</Td>
                                            <Td>{d.source || '—'}</Td>
                                            <Td className="whitespace-nowrap">v{d.version}</Td>
                                            <Td>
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
                            {r.details && <MarkdownContent>{r.details}</MarkdownContent>}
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
