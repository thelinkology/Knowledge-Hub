'use client'

import { useState } from 'react'
import Link from 'next/link'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Pagination from '@/components/ui/Pagination'
import Table from '@/components/ui/Table'
import { toastError } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import ApprovalTag from './ApprovalTag'
import EntryDialog from './EntryDialog'
import ScopeTag from './ScopeTag'
import useTimeChanges from './useTimeChanges'
import { DeleteIcon, EditIcon } from '@/configs/icons.config'
import { getClientPath } from '@/configs/app.config'
import { TIME_ENTRIES_PAGE_SIZE } from '@/constants/app.constant'
import { useSWRTimeEntries } from '@/services/time'
import useSession from '@/utils/hooks/useSession'
import { formatDate } from '@/utils/dates'
import { formatHours, hoursLabel, isWeekLocked } from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'
import classNames from '@/utils/classNames'
import { isAdminRole } from '@/@types/auth/Roles'
import type { TimeEntry, TimeReportQuery } from '@/@types/time/TimeEntry'

const { THead, TBody, Tr, Th, Td } = Table

interface EntriesTableProps {
    query: TimeReportQuery
    /** The client is the page's own: no column for it */
    hideClient?: boolean
}

/**
 * The entries behind a report, the latest first. People can correct their own here; an administrator anyone's (it is
 * written to the audit log). Once their week is submitted they can't change until it is withdrawn or sent back.
 */
export default function EntriesTable({ query, hideClient }: EntriesTableProps) {
    const { user, can } = useSession()
    const { remove } = useTimeChanges()
    const [page, setPage] = useState(1)
    const entries = useSWRTimeEntries(query, page)
    const [editing, setEditing] = useState<TimeEntry | null>(null)
    const [deleting, setDeleting] = useState<TimeEntry | null>(null)
    const [busy, setBusy] = useState(false)
    const canChange = (entry: TimeEntry) =>
        can('time.track') && !isWeekLocked(entry.approval) && (entry.personId === user?.id || isAdminRole(user?.role))

    const confirmDelete = async () => {
        if (!deleting) return
        setBusy(true)
        try {
            await remove(deleting.id)
            // The page's only row is gone: the page before it
            if (entries.data?.records.length === 1 && page > 1) setPage(page - 1)
            setDeleting(null)
        } catch (error) {
            toastError('The entry couldn’t be deleted.', error)
        } finally {
            setBusy(false)
        }
    }

    const { data } = entries
    return (
        <Card
            bodyClass="p-0"
            header={{
                content: 'Time entries',
                extra: data && (
                    <span className="text-sm text-gray-500 tabular-nums dark:text-gray-400">
                        {data.total.toLocaleString()} {data.total === 1 ? 'entry' : 'entries'}
                    </span>
                ),
            }}
        >
            {entries.error && !data ? (
                <ErrorState
                    title="Couldn’t load the entries"
                    message={`${tryGetErrorMessage(entries.error)} Check your connection and try again.`}
                    onRetry={() => void entries.mutate()}
                />
            ) : !data ? (
                <Loading loading message="Loading the entries…" />
            ) : (
                <div
                    className={classNames(
                        'relative overflow-x-auto transition-opacity',
                        entries.isLoading && 'opacity-60',
                    )}
                    aria-busy={entries.isLoading}
                >
                    <Table hoverable compact>
                        <THead>
                            <Tr>
                                <Th>Date</Th>
                                {!hideClient && <Th>Client</Th>}
                                <Th>Task</Th>
                                <Th>Person</Th>
                                <Th>Description</Th>
                                <Th>Scope</Th>
                                <Th>Approval</Th>
                                <Th className="text-right">Hours</Th>
                                <Th>
                                    <span className="sr-only">Actions</span>
                                </Th>
                            </Tr>
                        </THead>
                        <TBody>
                            {data.records.map((entry) => (
                                <Tr key={entry.id}>
                                    <Td className="whitespace-nowrap tabular-nums">{formatDate(entry.spentOn)}</Td>
                                    {!hideClient && (
                                        <Td className="whitespace-nowrap">
                                            <Link
                                                href={getClientPath(entry.task.clientId, 'time')}
                                                className="font-semibold hover:text-primary hover:underline"
                                            >
                                                {entry.task.clientName}
                                            </Link>
                                        </Td>
                                    )}
                                    <Td className="min-w-44">
                                        <span className="mr-2 text-xs font-semibold text-gray-500 dark:text-gray-400">
                                            {entry.task.code}
                                        </span>
                                        {entry.task.title}
                                    </Td>
                                    <Td className="whitespace-nowrap">{entry.personName}</Td>
                                    <Td className="min-w-40 text-gray-500 dark:text-gray-400">{entry.note || '–'}</Td>
                                    <Td>
                                        <ScopeTag scoped={entry.scoped} />
                                    </Td>
                                    <Td>
                                        {entry.approval ? (
                                            <ApprovalTag status={entry.approval} />
                                        ) : (
                                            <span title="Not submitted" className="text-gray-500 dark:text-gray-400">
                                                <span aria-hidden>–</span>
                                                <span className="sr-only">Not submitted</span>
                                            </span>
                                        )}
                                    </Td>
                                    <Td className="text-right font-semibold text-gray-900 tabular-nums dark:text-gray-100">
                                        {formatHours(entry.minutes)}
                                    </Td>
                                    <Td className="text-right whitespace-nowrap">
                                        {canChange(entry) && (
                                            <>
                                                <Button
                                                    size="xs"
                                                    variant="plain"
                                                    icon={<EditIcon />}
                                                    aria-label={`Edit ${hoursLabel(entry.minutes)} on ${entry.task.code}`}
                                                    title="Edit"
                                                    onClick={() => setEditing(entry)}
                                                />
                                                <Button
                                                    size="xs"
                                                    variant="plain"
                                                    icon={<DeleteIcon />}
                                                    aria-label={`Delete ${hoursLabel(entry.minutes)} on ${entry.task.code}`}
                                                    title="Delete"
                                                    onClick={() => setDeleting(entry)}
                                                />
                                            </>
                                        )}
                                    </Td>
                                </Tr>
                            ))}
                        </TBody>
                    </Table>
                </div>
            )}
            {data && data.total > TIME_ENTRIES_PAGE_SIZE && (
                <div className="flex justify-end border-t border-gray-200 p-4 dark:border-gray-700">
                    <Pagination
                        total={data.total}
                        pageSize={TIME_ENTRIES_PAGE_SIZE}
                        currentPage={page}
                        onChange={setPage}
                    />
                </div>
            )}

            {editing && <EntryDialog entry={editing} day={editing.spentOn} onClose={() => setEditing(null)} />}
            <ConfirmDialog
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                type="danger"
                title="Delete this time entry?"
                confirmText="Delete"
                loading={busy}
                onConfirm={() => void confirmDelete()}
            >
                {deleting &&
                    `${hoursLabel(deleting.minutes)} by ${deleting.personName} on ${deleting.task.code} (${deleting.task.clientName}) are deleted for good.`}
            </ConfirmDialog>
        </Card>
    )
}
