'use client'

import { useState } from 'react'
import { useSWRConfig } from 'swr'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Pagination from '@/components/ui/Pagination'
import Segment from '@/components/ui/Segment'
import Table from '@/components/ui/Table'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import UserAvatar from '@/components/shared/UserAvatar'
import ReviewTimesheetDialog from './ReviewTimesheetDialog'
import { ApproveIcon } from '@/configs/icons.config'
import { TIMESHEETS_PAGE_SIZE } from '@/constants/app.constant'
import { apiDecideTimesheet, isTimeKey, useSWRTimesheets } from '@/services/time'
import { formatHours, weekRange } from '@/utils/timeTracking'
import { formatDateTime, fromNow } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import useUrlChoice from '@/utils/hooks/useUrlChoice'
import {
    TIMESHEET_STATUSES,
    timesheetStatusLabel,
    type DecideTimesheetInput,
    type TeamTimesheet,
    type TimesheetStatus,
} from '@/@types/time/TimeEntry'

const { THead, TBody, Tr, Th, Td } = Table

const EMPTY: Record<TimesheetStatus, { title: string; description: string }> = {
    pending: { title: 'Nothing to approve', description: 'Timesheets appear here when people submit their week.' },
    approved: { title: 'No approved timesheets yet', description: 'Timesheets you and other approvers approve.' },
    returned: {
        title: 'No timesheets sent back',
        description: 'Timesheets stay here until their person submits them again.',
    },
}

/** The team's submitted weeks, for approvers: what waits for them, and what was approved or sent back */
export default function ApprovalsView() {
    const { user } = useSession()
    const { mutate } = useSWRConfig()
    const [status, setStatus] = useUrlChoice<TimesheetStatus>('approval', TIMESHEET_STATUSES, 'pending')
    const [page, setPage] = useState(1)
    const list = useSWRTimesheets(status, page)
    const [reviewing, setReviewing] = useState<TeamTimesheet | null>(null)
    const [approving, setApproving] = useState<string | null>(null)
    const { data } = list

    const decide = async (timesheet: TeamTimesheet, input: DecideTimesheetInput) => {
        const what = `${timesheet.personName}’s timesheet`
        try {
            await apiDecideTimesheet(timesheet.id, input)
            toastSuccess(input.decision === 'approve' ? `${what} approved.` : `${what} sent back.`)
            // The page's only row moves to another list: the page before it
            if (data?.records.length === 1 && page > 1) setPage(page - 1)
            return true
        } catch (error) {
            toastError(
                `${what} couldn’t be ${input.decision === 'approve' ? 'approved' : 'sent back'}. ${tryGetErrorMessage(error)}`,
            )
            return false
        } finally {
            void mutate(isTimeKey)
        }
    }

    const approve = async (timesheet: TeamTimesheet) => {
        setApproving(timesheet.id)
        await decide(timesheet, { decision: 'approve' })
        setApproving(null)
    }

    return (
        <Card bodyClass="p-0">
            <div className="flex flex-col gap-3 border-b border-gray-200 p-4 md:flex-row md:items-center md:justify-between dark:border-gray-700">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                    A submitted week’s hours are locked. Approve it, or send it back so the person can correct it.
                </p>
                <Segment
                    size="sm"
                    value={status}
                    onChange={(value) => {
                        if (typeof value !== 'string' || !value) return
                        setStatus(value as TimesheetStatus)
                        setPage(1)
                    }}
                    aria-label="Filter by approval"
                    className="self-start md:self-auto"
                >
                    {TIMESHEET_STATUSES.map((value) => (
                        <Segment.Item key={value} value={value} type="button">
                            {value === 'pending' ? 'Pending' : timesheetStatusLabel[value]}
                        </Segment.Item>
                    ))}
                </Segment>
            </div>

            {list.error && !data ? (
                <ErrorState
                    title="Couldn’t load the timesheets"
                    message={`${tryGetErrorMessage(list.error)} Check your connection and try again.`}
                    onRetry={() => void list.mutate()}
                />
            ) : !data ? (
                <Loading loading message="Loading the timesheets…" />
            ) : data.records.length === 0 ? (
                <EmptyState icon={<ApproveIcon />} {...EMPTY[status]} />
            ) : (
                <Table hoverable compact>
                    <THead>
                        <Tr>
                            <Th>Person</Th>
                            <Th>Week</Th>
                            <Th className="text-right">Scoped</Th>
                            <Th className="text-right">Not scoped</Th>
                            <Th className="text-right">Total</Th>
                            <Th>{status === 'pending' ? 'Submitted' : 'Decided'}</Th>
                            <Th>
                                <span className="sr-only">Actions</span>
                            </Th>
                        </Tr>
                    </THead>
                    <TBody>
                        {data.records.map((t) => {
                            const when = t.decidedAt ?? t.submittedAt
                            return (
                                <Tr key={t.id}>
                                    <Td>
                                        <span className="flex items-center gap-3 whitespace-nowrap">
                                            <UserAvatar userId={t.personId ?? t.id} name={t.personName} size={32} />
                                            <span className="font-semibold text-gray-900 dark:text-gray-100">
                                                {t.personName}
                                                {t.personId === user?.id && (
                                                    <span className="font-normal text-gray-500 dark:text-gray-400">
                                                        {' '}
                                                        (you)
                                                    </span>
                                                )}
                                            </span>
                                        </span>
                                    </Td>
                                    <Td className="whitespace-nowrap tabular-nums">{weekRange(t.weekStart)}</Td>
                                    <Td className="text-right tabular-nums">{formatHours(t.scopedMinutes)}</Td>
                                    <Td className="text-right tabular-nums">{formatHours(t.otherMinutes)}</Td>
                                    <Td className="text-right font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                        {formatHours(t.scopedMinutes + t.otherMinutes)}
                                    </Td>
                                    <Td className="whitespace-nowrap">
                                        <time dateTime={when.toISOString()} title={formatDateTime(when)}>
                                            {fromNow(when)}
                                        </time>
                                        {t.decidedByName && (
                                            <span className="block text-xs text-gray-500 dark:text-gray-400">
                                                by {t.decidedByName}
                                            </span>
                                        )}
                                    </Td>
                                    <Td>
                                        <span className="flex justify-end gap-2">
                                            <Button
                                                size="xs"
                                                aria-label={`${status === 'pending' ? 'Review' : 'Open'} ${t.personName}, ${weekRange(t.weekStart)}`}
                                                onClick={() => setReviewing(t)}
                                            >
                                                {status === 'pending' ? 'Review' : 'Open'}
                                            </Button>
                                            {status === 'pending' && (
                                                <Button
                                                    size="xs"
                                                    variant="solid"
                                                    loading={approving === t.id}
                                                    disabled={!!approving && approving !== t.id}
                                                    aria-label={`Approve ${t.personName}, ${weekRange(t.weekStart)}`}
                                                    onClick={() => void approve(t)}
                                                >
                                                    Approve
                                                </Button>
                                            )}
                                        </span>
                                    </Td>
                                </Tr>
                            )
                        })}
                    </TBody>
                </Table>
            )}
            {data && data.total > TIMESHEETS_PAGE_SIZE && (
                <div className="flex justify-end border-t border-gray-200 p-4 dark:border-gray-700">
                    <Pagination
                        total={data.total}
                        pageSize={TIMESHEETS_PAGE_SIZE}
                        currentPage={page}
                        onChange={setPage}
                    />
                </div>
            )}

            {reviewing && (
                <ReviewTimesheetDialog
                    key={reviewing.id}
                    timesheet={reviewing}
                    onDecide={decide}
                    onClose={() => setReviewing(null)}
                />
            )}
        </Card>
    )
}
