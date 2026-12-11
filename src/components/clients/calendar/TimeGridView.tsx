'use client'

import { useEffect, useMemo, useRef } from 'react'
import dayjs from 'dayjs'
import CalendarChip from './CalendarChip'
import { layoutDay, layoutWeek } from '@/utils/calendar'
import classNames from '@/utils/classNames'
import type { CalendarOccurrence } from './calendarItems'

interface TimeGridViewProps {
    /** The days shown: a week (7) or one day */
    days: string[]
    today: string
    occurrences: CalendarOccurrence[]
    onOpen: (occurrence: CalendarOccurrence) => void
    /** An hour was clicked (new event then); undefined when the person can't add */
    onAddAt?: (day: string, hour: number) => void
}

const HOUR = 48
const HOURS = Array.from({ length: 24 }, (_, h) => h)
/** Opens scrolled to the working day */
const FIRST_HOUR_SHOWN = 7

const hourLabel = (h: number) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`)

/** The week or day view: all-day events in a row on top, timed events on an hour grid */
export default function TimeGridView({ days, today, occurrences, onOpen, onAddAt }: TimeGridViewProps) {
    const scroller = useRef<HTMLDivElement | null>(null)
    const allDay = useMemo(
        () =>
            layoutWeek(
                occurrences.filter((o) => !o.item.startTime),
                days,
            ),
        [occurrences, days],
    )
    const lanes = Math.max(1, ...allDay.map((s) => s.lane + 1))
    const columns = `56px repeat(${days.length}, minmax(0, 1fr))`

    useEffect(() => {
        if (scroller.current) scroller.current.scrollTop = FIRST_HOUR_SHOWN * HOUR
    }, [])

    return (
        <div className="overflow-x-auto">
            <div className={classNames(days.length > 1 && 'min-w-[720px]')}>
                <div
                    className="grid border-b border-gray-200 dark:border-gray-700"
                    style={{ gridTemplateColumns: columns }}
                >
                    <div />
                    {days.map((day) => (
                        <div key={day} className="py-2 text-center">
                            <div className="text-xs font-semibold text-gray-500 uppercase">
                                {dayjs(day).format('ddd')}
                            </div>
                            <div
                                className={classNames(
                                    'mx-auto mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-lg font-semibold',
                                    day === today
                                        ? 'bg-primary-solid text-on-primary-solid'
                                        : 'text-gray-900 dark:text-gray-100',
                                )}
                                aria-current={day === today ? 'date' : undefined}
                            >
                                {dayjs(day).date()}
                            </div>
                        </div>
                    ))}
                </div>

                <div
                    className="grid border-b border-gray-200 dark:border-gray-700"
                    style={{ gridTemplateColumns: columns }}
                >
                    <div className="py-2 pr-2 text-right text-xs text-gray-500">All day</div>
                    <div
                        className="grid gap-y-1 py-1"
                        style={{
                            gridColumn: `2 / span ${days.length}`,
                            gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
                            gridTemplateRows: `repeat(${lanes}, 26px)`,
                        }}
                    >
                        {allDay.map((s) => (
                            <CalendarChip
                                key={s.occurrence.key}
                                occurrence={s.occurrence}
                                onOpen={onOpen}
                                continuesBefore={s.continuesBefore}
                                continuesAfter={s.continuesAfter}
                                className="mx-0.5"
                                style={{ gridColumn: `${s.startCol + 1} / span ${s.span}`, gridRow: s.lane + 1 }}
                            />
                        ))}
                    </div>
                </div>

                <div ref={scroller} className="max-h-[640px] overflow-y-auto">
                    <div className="relative grid" style={{ gridTemplateColumns: columns, height: 24 * HOUR }}>
                        <div aria-hidden>
                            {HOURS.map((h) => (
                                <div
                                    key={h}
                                    className="relative pr-2 text-right text-xs text-gray-500"
                                    style={{ height: HOUR }}
                                >
                                    {h > 0 && <span className="relative -top-2">{hourLabel(h)}</span>}
                                </div>
                            ))}
                        </div>
                        {days.map((day) => {
                            const blocks = layoutDay(occurrences.filter((o) => o.startsOn === day && o.item.startTime))
                            return (
                                <div
                                    key={day}
                                    className={classNames(
                                        'relative border-l border-gray-200 dark:border-gray-700',
                                        day === today && 'bg-primary-subtle/30',
                                    )}
                                >
                                    {HOURS.map((h) => (
                                        <div
                                            key={h}
                                            className={classNames(
                                                'border-t border-gray-100 dark:border-gray-800',
                                                onAddAt && 'cursor-pointer hover:bg-primary-subtle/40',
                                            )}
                                            style={{ height: HOUR }}
                                            onClick={onAddAt ? () => onAddAt(day, h) : undefined}
                                        />
                                    ))}
                                    {blocks.map((b) => (
                                        <CalendarChip
                                            key={b.occurrence.key}
                                            occurrence={b.occurrence}
                                            onOpen={onOpen}
                                            block
                                            className="absolute"
                                            style={{
                                                top: (b.startMin / 60) * HOUR + 1,
                                                height: ((b.endMin - b.startMin) / 60) * HOUR - 2,
                                                left: `calc(${(b.column / b.columns) * 100}% + 2px)`,
                                                width: `calc(${100 / b.columns}% - 4px)`,
                                            }}
                                        />
                                    ))}
                                </div>
                            )
                        })}
                    </div>
                </div>
            </div>
        </div>
    )
}
