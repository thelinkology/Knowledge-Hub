'use client'

import Link from 'next/link'
import dayjs from 'dayjs'
import Card from '@/components/ui/Card'
import { BoardIcon, CalendarIcon, IssueIcon } from '@/configs/icons.config'
import { getClientPath, getIssuePath } from '@/configs/app.config'
import { addDays, timeRange } from '@/utils/calendar'
import { COMING_UP_DAYS } from '@/utils/home'
import { eventKindLabel } from '@/@types/calendar/ClientEvent'
import type { HomeAgendaItem } from '@/@types/reports/Overview'

interface HomeComingUpCardProps {
    items: HomeAgendaItem[]
    /** The server's today (YYYY-MM-DD) */
    today: string
    className?: string
}

const dayLabel = (day: string, today: string) =>
    day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : dayjs(day).format('dddd D MMM')

const hrefOf = (item: HomeAgendaItem) =>
    item.kind === 'issue'
        ? getIssuePath(item.id)
        : getClientPath(item.clientId, item.kind === 'task' ? 'tasks' : 'calendar')

const whatOf = (item: HomeAgendaItem) =>
    item.kind === 'event'
        ? `${item.eventKind ? eventKindLabel[item.eventKind] : 'Event'} · ${timeRange(item.startTime, item.endTime)}`
        : `${item.code} due`

/** Home's "Coming up": the next week's events and due dates across clients, by day */
export default function HomeComingUpCard({ items, today, className }: HomeComingUpCardProps) {
    const days = [...new Set(items.map((i) => i.startsOn))]
    return (
        <Card
            className={className}
            header={{ content: <h2 className="text-base font-semibold">Coming up this week</h2> }}
        >
            {items.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                    Nothing in the next {COMING_UP_DAYS} days: no client events, and no open tasks or issues due.
                </p>
            ) : (
                <div className="space-y-4">
                    {days.map((day) => (
                        <section key={day} aria-label={dayLabel(day, today)}>
                            <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-gray-500 uppercase dark:text-gray-400">
                                {dayLabel(day, today)}
                            </h3>
                            <ul className="space-y-1">
                                {items
                                    .filter((i) => i.startsOn === day)
                                    .map((item) => (
                                        <li key={item.key}>
                                            <Link
                                                href={hrefOf(item)}
                                                className="flex items-start gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-primary dark:hover:bg-gray-700/40"
                                            >
                                                <span aria-hidden className="mt-0.5 text-base text-gray-400">
                                                    {item.kind === 'event' ? (
                                                        <CalendarIcon />
                                                    ) : item.kind === 'issue' ? (
                                                        <IssueIcon />
                                                    ) : (
                                                        <BoardIcon />
                                                    )}
                                                </span>
                                                <span className="min-w-0">
                                                    <span className="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                                                        {item.title}
                                                    </span>
                                                    <span className="block truncate text-xs text-gray-500 tabular-nums dark:text-gray-400">
                                                        {item.clientName} · {whatOf(item)}
                                                    </span>
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                            </ul>
                        </section>
                    ))}
                </div>
            )}
        </Card>
    )
}
