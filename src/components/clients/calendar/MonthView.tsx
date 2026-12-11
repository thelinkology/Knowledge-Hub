'use client'

import { useMemo } from 'react'
import dayjs from 'dayjs'
import CalendarChip from './CalendarChip'
import { hiddenPerDay, layoutWeek, monthGrid } from '@/utils/calendar'
import classNames from '@/utils/classNames'
import type { CalendarOccurrence } from './calendarItems'

interface MonthViewProps {
    anchor: string
    today: string
    occurrences: CalendarOccurrence[]
    onOpen: (occurrence: CalendarOccurrence) => void
    /** A day's empty space was clicked (new event that day); undefined when the person can't add */
    onAddOn?: (day: string) => void
    /** "+2 more": show that day */
    onShowDay: (day: string) => void
}

/** Bars shown per day before "+n more" */
const LANES = 3
const LANE_HEIGHT = 30
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** The month as week rows; multi-day events are one bar across their days */
export default function MonthView({ anchor, today, occurrences, onOpen, onAddOn, onShowDay }: MonthViewProps) {
    const weeks = useMemo(() => monthGrid(anchor), [anchor])
    const month = dayjs(anchor).month()

    return (
        <div className="overflow-x-auto">
            <div className="min-w-[720px]">
                <div aria-hidden className="grid grid-cols-7 border-b border-gray-200 dark:border-gray-700">
                    {WEEKDAYS.map((day) => (
                        <div
                            key={day}
                            className="py-3 text-center text-sm font-semibold text-gray-900 dark:text-gray-100"
                        >
                            {day}
                        </div>
                    ))}
                </div>
                {weeks.map((days) => {
                    const segments = layoutWeek(occurrences, days)
                    const hidden = hiddenPerDay(segments, LANES)
                    return (
                        <div
                            key={days[0]}
                            className="relative border-b border-gray-200 last:border-b-0 dark:border-gray-700"
                            style={{ minHeight: 40 + LANES * LANE_HEIGHT + 24 }}
                        >
                            <div className="absolute inset-0 grid grid-cols-7">
                                {days.map((day, col) => {
                                    const outside = dayjs(day).month() !== month
                                    return (
                                        <div
                                            key={day}
                                            className={classNames(
                                                'border-gray-200 dark:border-gray-700',
                                                col > 0 && 'border-l',
                                                outside ? 'calendar-outside-day' : 'bg-gray-50/60 dark:bg-gray-800/30',
                                                onAddOn && 'cursor-pointer hover:bg-primary-subtle/40',
                                            )}
                                            onClick={onAddOn ? () => onAddOn(day) : undefined}
                                        >
                                            <div className="flex justify-end p-2">
                                                <span
                                                    className={classNames(
                                                        'inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-semibold',
                                                        day === today
                                                            ? 'border-2 border-primary text-primary'
                                                            : outside
                                                              ? 'text-gray-400 dark:text-gray-500'
                                                              : 'text-gray-600 dark:text-gray-300',
                                                    )}
                                                    aria-current={day === today ? 'date' : undefined}
                                                >
                                                    {dayjs(day).date()}
                                                </span>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                            <div
                                className="pointer-events-none relative grid grid-cols-7 gap-y-1 px-0.5 pt-11 pb-2"
                                style={{ gridAutoRows: `${LANE_HEIGHT - 4}px` }}
                            >
                                {segments
                                    .filter((s) => s.lane < LANES)
                                    .map((s) => (
                                        <CalendarChip
                                            key={`${s.occurrence.key}:${days[0]}`}
                                            occurrence={s.occurrence}
                                            onOpen={onOpen}
                                            continuesBefore={s.continuesBefore}
                                            continuesAfter={s.continuesAfter}
                                            className="mx-0.5"
                                            style={{
                                                gridColumn: `${s.startCol + 1} / span ${s.span}`,
                                                gridRow: s.lane + 1,
                                            }}
                                        />
                                    ))}
                                {hidden.map((count, col) =>
                                    count ? (
                                        <button
                                            key={col}
                                            type="button"
                                            className="pointer-events-auto mx-1 self-center rounded px-1 text-left text-xs font-semibold text-primary hover:underline"
                                            style={{ gridColumn: col + 1, gridRow: LANES + 1 }}
                                            onClick={() => onShowDay(days[col])}
                                        >
                                            +{count} more
                                        </button>
                                    ) : null,
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
