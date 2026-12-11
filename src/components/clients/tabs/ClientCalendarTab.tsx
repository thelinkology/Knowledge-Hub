'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Segment from '@/components/ui/Segment'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import MonthView from '@/components/clients/calendar/MonthView'
import TimeGridView from '@/components/clients/calendar/TimeGridView'
import EventDialog from '@/components/clients/calendar/EventDialog'
import { calendarOccurrences, type CalendarOccurrence } from '@/components/clients/calendar/calendarItems'
import { AddIcon, NextIcon, PrevIcon } from '@/configs/icons.config'
import { getClientPath, getIssuePath } from '@/configs/app.config'
import { useSWRClientCalendar } from '@/services/events'
import { getClientState } from '@/stores/AppStores'
import { dateKey, shiftAnchor, viewRange, viewTitle, weekOf, type CalendarView } from '@/utils/calendar'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import useUrlChoice from '@/utils/hooks/useUrlChoice'
import classNames from '@/utils/classNames'
import {
    EVENT_KINDS,
    eventKindAccentClass,
    eventKindChipClass,
    eventKindLabel,
    type ClientEvent,
} from '@/@types/calendar/ClientEvent'

interface ClientCalendarTabProps {
    clientId: string
}

const VIEW_CHOICES: readonly CalendarView[] = ['month', 'week', 'day']

const VIEWS: { value: CalendarView; label: string }[] = [
    { value: 'month', label: 'Month' },
    { value: 'week', label: 'Week' },
    { value: 'day', label: 'Day' },
]

/** The event being edited, or a new one starting on a day (and hour, from the time grid) */
type Editing = { event: ClientEvent } | { start: { day: string; hour?: number } } | null

/**
 * The client page's "Calendar" tab: the client's meetings, workshops, milestones and go-lives, with the due dates
 * of its tasks and issues, by month, week or day. Opening an event edits it; opening a due date goes to the task
 * board or the issue. The view (month / week / day) lives in the URL: `?cal=week`.
 */
export default function ClientCalendarTab({ clientId }: ClientCalendarTabProps) {
    const router = useRouter()
    const { can } = useSession()
    const canManage = can('clients.manage')
    const today = dateKey(new Date())
    const [view, setView] = useUrlChoice<CalendarView>('cal', VIEW_CHOICES, 'month')
    const [anchor, setAnchor] = useState(today)
    const [editing, setEditing] = useState<Editing>(null)
    const calendar = useSWRClientCalendar(clientId, { keepPreviousData: true })

    const range = viewRange(view, anchor)
    const occurrences = useMemo(
        () => (calendar.data ? calendarOccurrences(calendar.data, range.start, range.end) : []),
        [calendar.data, range.start, range.end],
    )

    const open = ({ item }: CalendarOccurrence) => {
        if (item.source.kind === 'event') {
            setEditing({ event: item.source.event })
            return
        }
        const { due } = item.source
        router.push(due.kind === 'issue' ? getIssuePath(due.id) : getClientPath(clientId, 'tasks'))
    }
    const showDay = (day: string) => {
        setAnchor(day)
        setView('day')
    }
    const addOn = canManage ? (day: string) => setEditing({ start: { day } }) : undefined
    const addAt = canManage ? (day: string, hour: number) => setEditing({ start: { day, hour } }) : undefined

    return (
        <Card bodyClass="p-0">
            <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-700">
                <div className="flex items-center gap-1">
                    <Button
                        size="sm"
                        variant="plain"
                        icon={<PrevIcon />}
                        aria-label={`Previous ${view}`}
                        onClick={() => setAnchor(shiftAnchor(view, anchor, -1))}
                    />
                    <Button size="sm" onClick={() => setAnchor(today)}>
                        Today
                    </Button>
                    <Button
                        size="sm"
                        variant="plain"
                        icon={<NextIcon />}
                        aria-label={`Next ${view}`}
                        onClick={() => setAnchor(shiftAnchor(view, anchor, 1))}
                    />
                </div>
                <h3 className="text-lg font-bold" aria-live="polite">
                    {viewTitle(view, anchor)}
                </h3>
                <div className="ml-auto flex flex-wrap items-center gap-3">
                    <Segment
                        size="sm"
                        value={view}
                        onChange={(value) => typeof value === 'string' && value && setView(value as CalendarView)}
                        aria-label="View"
                    >
                        {VIEWS.map((v) => (
                            <Segment.Item key={v.value} value={v.value} type="button">
                                {v.label}
                            </Segment.Item>
                        ))}
                    </Segment>
                    {canManage && (
                        <Button
                            size="sm"
                            variant="solid"
                            icon={<AddIcon />}
                            onClick={() => setEditing({ start: { day: view === 'month' ? today : anchor } })}
                        >
                            New event
                        </Button>
                    )}
                </div>
            </div>

            <ul className="flex flex-wrap gap-x-4 gap-y-1 px-5 py-2.5 text-xs" aria-label="Legend">
                {EVENT_KINDS.map((kind) => (
                    <li key={kind} className="flex items-center gap-1.5">
                        <span
                            aria-hidden
                            className={classNames(
                                'h-3 w-3 rounded-sm border-l-[3px]',
                                eventKindChipClass[kind],
                                eventKindAccentClass[kind],
                            )}
                        />
                        {eventKindLabel[kind]}
                    </li>
                ))}
                <li className="flex items-center gap-1.5">
                    <span
                        aria-hidden
                        className="h-3 w-3 rounded-sm border border-dashed border-gray-400 bg-white dark:bg-gray-800"
                    />
                    Task or issue due
                </li>
            </ul>

            <div className="px-5 pb-5">
                {calendar.error && !calendar.data ? (
                    <ErrorState
                        title="Couldn’t load the calendar"
                        message={`${tryGetErrorMessage(calendar.error)} Check your connection and try again.`}
                        onRetry={() => void calendar.mutate()}
                    />
                ) : !calendar.data ? (
                    <Loading loading message="Loading the calendar…" />
                ) : view === 'month' ? (
                    <MonthView
                        anchor={anchor}
                        today={today}
                        occurrences={occurrences}
                        onOpen={open}
                        onAddOn={addOn}
                        onShowDay={showDay}
                    />
                ) : (
                    <TimeGridView
                        days={view === 'week' ? weekOf(anchor) : [anchor]}
                        today={today}
                        occurrences={occurrences}
                        onOpen={open}
                        onAddAt={addAt}
                    />
                )}
            </div>

            {editing && (
                <EventDialog
                    clientId={clientId}
                    event={'event' in editing ? editing.event : null}
                    start={'start' in editing ? editing.start : undefined}
                    canManage={canManage}
                    onClose={() => setEditing(null)}
                    onChanged={() => {
                        void calendar.mutate()
                        // The client's "Next event" tile
                        void getClientState(clientId).refresh()
                    }}
                />
            )}
        </Card>
    )
}
