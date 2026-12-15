'use client'

import type { ReactNode } from 'react'
import Button from '@/components/ui/Button'
import { NextIcon, PrevIcon } from '@/configs/icons.config'
import { addDays } from '@/utils/calendar'
import { mondayOf } from '@/utils/gantt'
import { hoursLabel, weekTitle } from '@/utils/timeTracking'
import { formatDate } from '@/utils/dates'

interface WeekNavProps {
    /** The week's Monday */
    start: string
    today: string
    /** The week's hours; undefined while it loads */
    minutes?: number
    onChange: (start: string) => void
    /** Beside the total (the week's approval) */
    children?: ReactNode
}

/** Previous and next week around the week's name, its total, and the way back to this week */
export default function WeekNav({ start, today, minutes, onChange, children }: WeekNavProps) {
    const thisWeek = mondayOf(today)
    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex items-center gap-1">
                <Button
                    size="sm"
                    icon={<PrevIcon />}
                    aria-label="Previous week"
                    title="Previous week"
                    onClick={() => onChange(addDays(start, -7))}
                />
                <Button
                    size="sm"
                    icon={<NextIcon />}
                    aria-label="Next week"
                    title="Next week"
                    onClick={() => onChange(addDays(start, 7))}
                />
            </div>
            <h2
                className="text-lg font-bold"
                title={`${formatDate(start)} – ${formatDate(addDays(start, 6))}`}
                aria-live="polite"
            >
                {weekTitle(start, today)}
            </h2>
            {minutes !== undefined && (
                <span className="rounded-full bg-primary-subtle px-3 py-0.5 text-sm font-semibold text-primary tabular-nums">
                    {hoursLabel(minutes)}
                </span>
            )}
            {children}
            {start !== thisWeek && (
                <Button size="sm" variant="plain" onClick={() => onChange(thisWeek)}>
                    Back to this week
                </Button>
            )}
        </div>
    )
}
