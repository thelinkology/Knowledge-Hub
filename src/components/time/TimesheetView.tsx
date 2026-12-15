'use client'

import { Fragment, useMemo, useState } from 'react'
import Link from 'next/link'
import dayjs from 'dayjs'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import { toastError, toastInfo, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import ApprovalTag from './ApprovalTag'
import EntryDialog from './EntryDialog'
import HoursCell from './HoursCell'
import SubmitTimesheet from './SubmitTimesheet'
import TaskPicker from './TaskPicker'
import TimesheetNotice from './TimesheetNotice'
import WeekNav from './WeekNav'
import useTimeChanges from './useTimeChanges'
import { CloseIcon, CopyIcon } from '@/configs/icons.config'
import { getClientPath } from '@/configs/app.config'
import { apiGetTimeWeek, useSWRTimeWeek } from '@/services/time'
import { addDays } from '@/utils/calendar'
import {
    formatHours,
    hoursLabel,
    isWeekLocked,
    sumMinutes,
    timesheetRows,
    weekDays,
    type TimesheetRow,
} from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'
import classNames from '@/utils/classNames'
import type { TimeEntry, TimeTask } from '@/@types/time/TimeEntry'

interface TimesheetViewProps {
    /** The week's Monday */
    start: string
    today: string
    onWeekChange: (start: string) => void
    /** Rows added to this week that have no hours yet (kept by the page, so they survive a look at another view) */
    extra: TimeTask[]
    onExtraChange: (change: (tasks: TimeTask[]) => TimeTask[]) => void
    /** Shows the week's entries one by one (the Time tracker) */
    onShowEntries: () => void
}

/** A change that deletes written work, held until the person confirms it */
type Removing = { what: 'row'; row: TimesheetRow } | { what: 'entry'; entry: TimeEntry }

/**
 * The week as a grid: a row per task, grouped by client, a column per day. Hours save as each cell is left, until the
 * week is submitted for approval: then it is read-only (unless it is withdrawn or sent back).
 * Everything here is the signed-in person's own time.
 */
export default function TimesheetView({
    start,
    today,
    onWeekChange,
    extra,
    onExtraChange,
    onShowEntries,
}: TimesheetViewProps) {
    const week = useSWRTimeWeek(start)
    const { save, remove } = useTimeChanges()
    const [opened, setOpened] = useState<{ entry: TimeEntry } | null>(null)
    const [removing, setRemoving] = useState<Removing | null>(null)
    const [busy, setBusy] = useState<'remove' | 'copy' | null>(null)

    const timesheet = week.data?.timesheet
    const locked = isWeekLocked(timesheet?.status)
    const entries = useMemo(() => week.data?.entries ?? [], [week.data])
    const rows = useMemo(() => timesheetRows(entries, locked ? [] : extra), [entries, extra, locked])
    const shown = useMemo(() => rows.map((row) => row.task.id), [rows])
    const days = weekDays(start)
    const total = sumMinutes(entries)

    const keepRow = (task: TimeTask) =>
        onExtraChange((tasks) => (tasks.some((t) => t.id === task.id) ? tasks : [...tasks, task]))

    const saveCell = async (task: TimeTask, day: string, entry: TimeEntry | undefined, minutes: number) => {
        // Clearing the last cell must not take the row away while someone is typing in it
        if (!minutes) keepRow(task)
        if (!minutes && entry?.note) {
            setRemoving({ what: 'entry', entry })
            return true
        }
        try {
            if (minutes) {
                await save(entry?.id ?? null, {
                    taskId: task.id,
                    spentOn: day,
                    minutes,
                    note: entry?.note ?? '',
                    scoped: entry?.scoped ?? true,
                })
            } else if (entry) {
                await remove(entry.id)
            }
            return true
        } catch (error) {
            toastError(`The hours couldn’t be saved. ${tryGetErrorMessage(error)}`)
            // The week may have been submitted in another tab
            void week.mutate()
            return false
        }
    }

    const removeRow = (row: TimesheetRow) => {
        if (row.total) setRemoving({ what: 'row', row })
        else onExtraChange((tasks) => tasks.filter((t) => t.id !== row.task.id))
    }

    const confirmRemove = async () => {
        if (!removing) return
        setBusy('remove')
        try {
            if (removing.what === 'entry') {
                await remove(removing.entry.id)
            } else {
                for (const entry of Object.values(removing.row.cells).flat()) await remove(entry.id)
                onExtraChange((tasks) => tasks.filter((t) => t.id !== removing.row.task.id))
                toastSuccess(`${removing.row.task.code} removed from the week.`)
            }
            setRemoving(null)
        } catch (error) {
            toastError('Some hours couldn’t be removed.', error)
            void week.mutate()
        } finally {
            setBusy(null)
        }
    }

    const copyLastWeek = async () => {
        setBusy('copy')
        try {
            const last = await apiGetTimeWeek(addDays(start, -7))
            const tasks = timesheetRows(last.entries)
                .map((row) => row.task)
                .filter((task) => !shown.includes(task.id))
            if (tasks.length === 0) {
                toastInfo(
                    last.entries.length
                        ? 'Last week’s tasks are all here already.'
                        : 'You logged no hours the week before.',
                )
                return
            }
            onExtraChange((current) => [...current, ...tasks])
            toastSuccess(`${tasks.length === 1 ? '1 task' : `${tasks.length} tasks`} copied, without hours.`)
        } catch (error) {
            toastError('Last week’s tasks couldn’t be copied.', error)
        } finally {
            setBusy(null)
        }
    }

    const dayClass = (day: string) =>
        classNames(day === today && 'text-primary', day !== today && dayjs(day).day() % 6 === 0 && 'text-gray-400')

    return (
        <>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <WeekNav start={start} today={today} minutes={week.data && total} onChange={onWeekChange}>
                    {timesheet && <ApprovalTag status={timesheet.status} />}
                </WeekNav>
                <div className="flex flex-wrap items-center gap-2">
                    {!locked && (
                        <Button
                            size="sm"
                            icon={<CopyIcon />}
                            loading={busy === 'copy'}
                            disabled={!week.data}
                            onClick={() => void copyLastWeek()}
                        >
                            Copy last week’s tasks
                        </Button>
                    )}
                    {week.data && <SubmitTimesheet key={start} week={week.data} />}
                </div>
            </div>
            {timesheet && <TimesheetNotice timesheet={timesheet} />}

            {week.error && !week.data ? (
                <ErrorState
                    title="Couldn’t load your timesheet"
                    message={`${tryGetErrorMessage(week.error)} Check your connection and try again.`}
                    onRetry={() => void week.mutate()}
                />
            ) : !week.data ? (
                <Loading loading message="Loading your week…" />
            ) : (
                <Card bodyClass="p-0">
                    <div className="relative overflow-x-auto">
                        <table className="w-full min-w-[900px] text-sm">
                            <thead>
                                <tr className="border-b border-gray-200 text-xs font-semibold text-gray-500 dark:border-gray-700 dark:text-gray-400">
                                    <th scope="col" className="px-5 py-3 text-left">
                                        Task
                                    </th>
                                    {days.map((day) => (
                                        <th
                                            key={day}
                                            scope="col"
                                            aria-current={day === today ? 'date' : undefined}
                                            className={classNames('w-[86px] px-1.5 py-3 text-center', dayClass(day))}
                                        >
                                            <span className="block uppercase">{dayjs(day).format('ddd')}</span>
                                            <span className="text-sm">{dayjs(day).format('D MMM')}</span>
                                        </th>
                                    ))}
                                    <th scope="col" className="w-20 px-3 py-3 text-right">
                                        Total
                                    </th>
                                    <th scope="col" className="w-12">
                                        <span className="sr-only">Remove</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.length === 0 && (
                                    <tr>
                                        <td colSpan={10} className="px-5 py-10 text-center">
                                            <p className="font-semibold text-gray-900 dark:text-gray-100">
                                                No tasks on this week yet
                                            </p>
                                            <p className="mt-1 text-gray-500 dark:text-gray-400">
                                                Add a task below and type your hours per day, or copy last week’s tasks.
                                            </p>
                                        </td>
                                    </tr>
                                )}
                                {rows.map((row, i) => {
                                    const { task } = row
                                    const newClient = task.clientId !== rows[i - 1]?.task.clientId
                                    return (
                                        <Fragment key={task.id}>
                                            {newClient && (
                                                <tr className="bg-gray-50 dark:bg-gray-900/60">
                                                    <th
                                                        scope="rowgroup"
                                                        colSpan={10}
                                                        className="px-5 py-1.5 text-left text-xs font-semibold text-gray-600 dark:text-gray-300"
                                                    >
                                                        <Link
                                                            href={getClientPath(task.clientId, 'time')}
                                                            className="hover:text-primary hover:underline"
                                                        >
                                                            {task.clientName}
                                                        </Link>
                                                    </th>
                                                </tr>
                                            )}
                                            <tr className="border-b border-gray-100 dark:border-gray-700/60">
                                                <th scope="row" className="max-w-0 px-5 py-2 text-left font-normal">
                                                    <span
                                                        className="line-clamp-2 font-semibold text-gray-900 dark:text-gray-100"
                                                        title={task.title}
                                                    >
                                                        {task.title}
                                                    </span>
                                                    <span className="text-xs text-gray-500 dark:text-gray-400">
                                                        {task.code}
                                                    </span>
                                                </th>
                                                {days.map((day) => {
                                                    const cell = row.cells[day] ?? []
                                                    return (
                                                        <td
                                                            key={day}
                                                            className={classNames(
                                                                'px-1.5 py-2',
                                                                day === today && 'bg-primary-subtle/50',
                                                            )}
                                                        >
                                                            <HoursCell
                                                                entries={cell}
                                                                locked={locked}
                                                                label={`${task.code} ${task.title}, ${dayjs(day).format('ddd D MMM')}`}
                                                                onSave={(minutes) =>
                                                                    saveCell(task, day, cell[0], minutes)
                                                                }
                                                                onOpen={() => cell[0] && setOpened({ entry: cell[0] })}
                                                                onShowEntries={onShowEntries}
                                                            />
                                                        </td>
                                                    )
                                                })}
                                                <td className="px-3 py-2 text-right font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                                    {formatHours(row.total)}
                                                </td>
                                                <td className="pr-3 text-right">
                                                    {!locked && (
                                                        <Button
                                                            size="xs"
                                                            variant="plain"
                                                            icon={<CloseIcon />}
                                                            aria-label={`Remove ${task.code} from this week`}
                                                            title="Remove from this week"
                                                            onClick={() => removeRow(row)}
                                                        />
                                                    )}
                                                </td>
                                            </tr>
                                        </Fragment>
                                    )
                                })}
                            </tbody>
                            <tfoot>
                                <tr className="font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                    <td className="px-5 py-3">
                                        {locked ? (
                                            'Total'
                                        ) : (
                                            <div className="max-w-md font-normal">
                                                <TaskPicker
                                                    size="sm"
                                                    aria-label="Add a task to this week"
                                                    placeholder="Add a task…"
                                                    value={null}
                                                    exclude={shown}
                                                    onChange={keepRow}
                                                />
                                            </div>
                                        )}
                                    </td>
                                    {days.map((day) => {
                                        const minutes = sumMinutes(entries.filter((e) => e.spentOn === day))
                                        return (
                                            <td
                                                key={day}
                                                className={classNames(
                                                    'px-1.5 py-3 text-center',
                                                    !minutes && 'font-normal text-gray-400',
                                                )}
                                            >
                                                {formatHours(minutes)}
                                            </td>
                                        )
                                    })}
                                    <td className="px-3 py-3 text-right text-primary">{formatHours(total)}</td>
                                    <td />
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </Card>
            )}

            {!locked && (
                <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                    Type hours as 7, 7.5 or 7:30; they save when you leave the cell. Hours go on main tasks and come out
                    of the client’s bucket unless you mark them not scoped (the note button on a cell).
                </p>
            )}

            {opened && <EntryDialog entry={opened.entry} day={opened.entry.spentOn} onClose={() => setOpened(null)} />}
            <ConfirmDialog
                isOpen={!!removing}
                onClose={() => setRemoving(null)}
                type="danger"
                title={
                    removing?.what === 'row' ? `Remove ${removing.row.task.code} from this week?` : 'Clear this day?'
                }
                confirmText="Delete the hours"
                loading={busy === 'remove'}
                onConfirm={() => void confirmRemove()}
            >
                {removing?.what === 'row'
                    ? `Your ${hoursLabel(removing.row.total)} on “${removing.row.task.title}” this week, and their descriptions, are deleted. The task itself stays.`
                    : removing &&
                      `${hoursLabel(removing.entry.minutes)} and the description “${removing.entry.note}” are deleted.`}
            </ConfirmDialog>
        </>
    )
}
