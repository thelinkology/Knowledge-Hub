'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import dayjs from 'dayjs'
import { useSWRConfig } from 'swr'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Dropdown from '@/components/ui/Dropdown'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import ApprovalTag from './ApprovalTag'
import EntryDialog from './EntryDialog'
import ScopeTag from './ScopeTag'
import TimerBar from './TimerBar'
import WeekNav from './WeekNav'
import useTimeChanges from './useTimeChanges'
import { CopyIcon, DeleteIcon, EditIcon, MoreIcon, StartIcon, TimerIcon } from '@/configs/icons.config'
import { getClientPath } from '@/configs/app.config'
import { apiSaveTimer, timerUrl, useSWRTimer, useSWRTimeWeek } from '@/services/time'
import { addDays } from '@/utils/calendar'
import { entriesByDay, formatHours, hoursLabel, isWeekLocked, sumMinutes } from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'
import type { TimeEntry } from '@/@types/time/TimeEntry'

interface TrackerViewProps {
    /** The week's Monday */
    start: string
    today: string
    onWeekChange: (start: string) => void
}

const dayTitle = (day: string, today: string) =>
    day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : dayjs(day).format('ddd D MMM')

const menuItem = (icon: ReactNode, label: string) => (
    <span className="flex items-center gap-2">
        <span aria-hidden className="text-lg">
            {icon}
        </span>
        {label}
    </span>
)

/** The timer, and the signed-in person's entries of a week one by one, by day, the latest first (to read once submitted) */
export default function TrackerView({ start, today, onWeekChange }: TrackerViewProps) {
    const week = useSWRTimeWeek(start)
    const timer = useSWRTimer()
    const { mutate } = useSWRConfig()
    const { save, remove } = useTimeChanges()
    /** The entry being edited; null = adding time */
    const [editing, setEditing] = useState<{ entry: TimeEntry | null } | null>(null)
    const [deleting, setDeleting] = useState<TimeEntry | null>(null)
    const [busy, setBusy] = useState(false)

    const timesheet = week.data?.timesheet
    const locked = isWeekLocked(timesheet?.status)
    const days = useMemo(() => entriesByDay(week.data?.entries ?? []), [week.data])
    // New entries start on today, or on the week being looked at
    const newDay = today >= start && today <= addDays(start, 6) ? today : start

    const resume = async (entry: TimeEntry) => {
        setBusy(true)
        try {
            const next = await apiSaveTimer({ taskId: entry.task.id, note: entry.note, scoped: entry.scoped }, false)
            void mutate(timerUrl, next, { revalidate: false })
        } catch (error) {
            toastError('The timer couldn’t be started.', error)
            void mutate(timerUrl)
        } finally {
            setBusy(false)
        }
    }

    const duplicate = async ({ task, spentOn, minutes, note, scoped }: TimeEntry) => {
        try {
            await save(null, { taskId: task.id, spentOn, minutes, note, scoped })
            toastSuccess('Time entry duplicated.')
        } catch (error) {
            toastError('The entry couldn’t be duplicated.', error)
        }
    }

    const confirmDelete = async () => {
        if (!deleting) return
        setBusy(true)
        try {
            await remove(deleting.id)
            setDeleting(null)
        } catch (error) {
            toastError('The entry couldn’t be deleted.', error)
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="flex flex-col gap-5">
            <TimerBar today={today} onAddTime={() => setEditing({ entry: null })} />
            <WeekNav
                start={start}
                today={today}
                minutes={week.data && sumMinutes(week.data.entries)}
                onChange={onWeekChange}
            >
                {timesheet && <ApprovalTag status={timesheet.status} />}
            </WeekNav>

            {week.error && !week.data ? (
                <ErrorState
                    title="Couldn’t load your hours"
                    message={`${tryGetErrorMessage(week.error)} Check your connection and try again.`}
                    onRetry={() => void week.mutate()}
                />
            ) : !week.data ? (
                <Loading loading message="Loading your hours…" />
            ) : days.length === 0 ? (
                <Card>
                    <EmptyState
                        icon={<TimerIcon />}
                        title="No hours this week"
                        description="Start the timer when you begin, or add the time you already worked."
                        action={
                            <Button size="sm" onClick={() => setEditing({ entry: null })}>
                                Add time
                            </Button>
                        }
                    />
                </Card>
            ) : (
                days.map(({ day, entries, total }) => (
                    <section key={day} aria-label={dayTitle(day, today)}>
                        <Card
                            bodyClass="p-0"
                            header={{
                                content: (
                                    <span className="text-base font-bold" title={dayjs(day).format('dddd D MMMM YYYY')}>
                                        {dayTitle(day, today)}
                                    </span>
                                ),
                                extra: (
                                    <span className="font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                        {formatHours(total)}
                                    </span>
                                ),
                            }}
                        >
                            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                                {entries.map((entry) => (
                                    <li
                                        key={entry.id}
                                        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 sm:flex-nowrap"
                                    >
                                        <button
                                            type="button"
                                            disabled={locked}
                                            onClick={() => setEditing({ entry })}
                                            className="min-w-0 flex-1 basis-full rounded-lg text-left enabled:hover:text-primary focus-visible:outline-2 focus-visible:outline-primary sm:basis-auto"
                                        >
                                            <span className="block truncate font-semibold text-gray-900 dark:text-gray-100">
                                                {entry.note || entry.task.title}
                                            </span>
                                            <span className="block truncate text-sm text-gray-500 dark:text-gray-400">
                                                {entry.task.code}
                                                {entry.note && ` ${entry.task.title}`}
                                            </span>
                                        </button>
                                        <Link
                                            href={getClientPath(entry.task.clientId, 'time')}
                                            className="max-w-48 truncate text-sm font-semibold text-gray-600 hover:text-primary hover:underline dark:text-gray-300"
                                        >
                                            {entry.task.clientName}
                                        </Link>
                                        <ScopeTag scoped={entry.scoped} />
                                        <span className="ml-auto w-14 text-right font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                            {formatHours(entry.minutes)}
                                        </span>
                                        <span className="flex items-center">
                                            <Button
                                                size="xs"
                                                variant="plain"
                                                icon={<StartIcon />}
                                                disabled={!!timer.data || busy}
                                                aria-label={`Start the timer on ${entry.task.code} again`}
                                                title={
                                                    timer.data
                                                        ? 'Stop the running timer first'
                                                        : 'Start the timer on this again'
                                                }
                                                onClick={() => void resume(entry)}
                                            />
                                            {!locked && (
                                                <Dropdown
                                                    placement="bottom-end"
                                                    renderTitle={
                                                        <Button
                                                            size="xs"
                                                            variant="plain"
                                                            icon={<MoreIcon />}
                                                            aria-label={`Actions for ${hoursLabel(entry.minutes)} on ${entry.task.code}`}
                                                            title="Actions"
                                                        />
                                                    }
                                                >
                                                    <Dropdown.Item
                                                        eventKey="edit"
                                                        onClick={() => setEditing({ entry })}
                                                    >
                                                        {menuItem(<EditIcon />, 'Edit')}
                                                    </Dropdown.Item>
                                                    <Dropdown.Item
                                                        eventKey="duplicate"
                                                        onClick={() => void duplicate(entry)}
                                                    >
                                                        {menuItem(<CopyIcon />, 'Duplicate')}
                                                    </Dropdown.Item>
                                                    <Dropdown.Item eventKey="delete" onClick={() => setDeleting(entry)}>
                                                        {menuItem(<DeleteIcon />, 'Delete')}
                                                    </Dropdown.Item>
                                                </Dropdown>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    </section>
                ))
            )}

            {editing && <EntryDialog entry={editing.entry} day={newDay} onClose={() => setEditing(null)} />}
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
                    `${hoursLabel(deleting.minutes)} on ${deleting.task.code} (${deleting.task.clientName}) are deleted for good.`}
            </ConfirmDialog>
        </div>
    )
}
