'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import Button from '@/components/ui/Button'
import Tooltip from '@/components/ui/Tooltip'
import { formatHours, hoursAxis, hoursLabel, type HoursBin } from '@/utils/timeTracking'
import classNames from '@/utils/classNames'
import type { TimeSplit } from '@/@types/time/TimeEntry'

/*
 * The hours dashboard's charts, drawn by hand like the Workload chart: scoped hours in the primary colour, the rest
 * in --chart-other, always in that order. Every bar says its numbers on hover and focus.
 */

const totalOf = ({ scoped, other }: TimeSplit) => scoped + other
const summary = (title: string, { scoped, other }: TimeSplit) =>
    `${title}: ${hoursLabel(scoped + other)} (${hoursLabel(scoped)} scoped, ${hoursLabel(other)} not scoped)`

/** What the two colours mean, for all the charts under it */
export function HoursLegend() {
    return (
        <ul className="flex gap-4 text-xs text-gray-600 dark:text-gray-300" aria-label="Legend">
            <li className="flex items-center gap-1.5">
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-primary" /> Scoped
            </li>
            <li className="flex items-center gap-1.5">
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-chart-other" /> Not scoped
            </li>
        </ul>
    )
}

/** At most about this many labels fit under the chart */
const MAX_LABELS = 8

/** Hours per day, week or month, as stacked columns; the same numbers as a table on request */
export function HoursOverTime({ bins }: { bins: HoursBin[] }) {
    const [asTable, setAsTable] = useState(false)
    const { max, ticks } = hoursAxis(Math.max(0, ...bins.map(totalOf)))
    const labelEvery = Math.ceil(bins.length / MAX_LABELS)
    const height = (minutes: number) => `${(minutes / 60 / max) * 100}%`

    return (
        <figure>
            <div className="mb-4 flex items-center justify-between gap-3">
                <HoursLegend />
                <Button size="xs" variant="plain" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
                    {asTable ? 'Show as chart' : 'Show as table'}
                </Button>
            </div>
            {asTable ? (
                <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-sm tabular-nums">
                        <thead>
                            <tr className="text-xs text-gray-500 dark:text-gray-400">
                                <th scope="col" className="py-1.5 text-left font-semibold">
                                    When
                                </th>
                                {['Scoped', 'Not scoped', 'Total'].map((head) => (
                                    <th key={head} scope="col" className="py-1.5 text-right font-semibold">
                                        {head}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                            {bins.map((bin) => (
                                <tr key={bin.key}>
                                    <th scope="row" className="py-1.5 text-left font-normal">
                                        {bin.title}
                                    </th>
                                    <td className="py-1.5 text-right">{formatHours(bin.scoped)}</td>
                                    <td className="py-1.5 text-right">{formatHours(bin.other)}</td>
                                    <td className="py-1.5 text-right font-semibold">{formatHours(totalOf(bin))}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="flex gap-2">
                    <div aria-hidden className="relative h-52 w-9 shrink-0 text-xs text-gray-500 dark:text-gray-400">
                        {ticks.map((tick) => (
                            <span
                                key={tick}
                                className="absolute right-0 translate-y-1/2 tabular-nums"
                                style={{ bottom: `${(tick / max) * 100}%` }}
                            >
                                {tick.toLocaleString('en-US')}
                            </span>
                        ))}
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="relative h-52">
                            {ticks.map((tick) => (
                                <span
                                    key={tick}
                                    aria-hidden
                                    className={classNames(
                                        'absolute inset-x-0 border-t',
                                        tick === 0
                                            ? 'border-gray-300 dark:border-gray-600'
                                            : 'border-gray-100 dark:border-gray-700',
                                    )}
                                    style={{ bottom: `${(tick / max) * 100}%` }}
                                />
                            ))}
                            <div className="absolute inset-0 flex items-stretch">
                                {bins.map((bin) => (
                                    <Tooltip
                                        key={bin.key}
                                        title={summary(bin.title, bin)}
                                        wrapperClass="group/bar block h-full min-w-0 flex-1"
                                        className="text-xs"
                                    >
                                        <div
                                            role="img"
                                            aria-label={summary(bin.title, bin)}
                                            tabIndex={totalOf(bin) ? 0 : undefined}
                                            className="flex h-full flex-col items-center justify-end gap-0.5 rounded-md px-px group-hover/bar:bg-gray-100/60 focus-visible:outline-2 focus-visible:outline-primary dark:group-hover/bar:bg-white/5"
                                        >
                                            {bin.other > 0 && (
                                                <span
                                                    className="w-full max-w-6 rounded-t bg-chart-other"
                                                    style={{ height: height(bin.other) }}
                                                />
                                            )}
                                            {bin.scoped > 0 && (
                                                <span
                                                    className="w-full max-w-6 bg-primary first:rounded-t"
                                                    style={{ height: height(bin.scoped) }}
                                                />
                                            )}
                                        </div>
                                    </Tooltip>
                                ))}
                            </div>
                        </div>
                        <div aria-hidden className="mt-1.5 flex h-4 text-xs text-gray-500 dark:text-gray-400">
                            {bins.map((bin, i) => (
                                <span key={bin.key} className="relative min-w-0 flex-1">
                                    {i % labelEvery === 0 && (
                                        <span
                                            className={classNames(
                                                'absolute left-1/2 -translate-x-1/2 whitespace-nowrap',
                                                // Half of them on a phone, where they would run into each other
                                                (i / labelEvery) % 2 === 1 && 'max-sm:hidden',
                                            )}
                                        >
                                            {bin.label}
                                        </span>
                                    )}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
            )}
            <figcaption className="sr-only">Hours logged over the period, in hours</figcaption>
        </figure>
    )
}

export interface HoursRow extends TimeSplit {
    key: string
    name: string
    /** A second line: the task's number, its client */
    detail?: ReactNode
    href?: string
}

/** This many rows show before "Show all" */
const TOP = 8

/** Hours per client, task or person, the most first: a bar each, with its total written at the end */
export function HoursBars({ rows, what }: { rows: HoursRow[]; what: string }) {
    const [all, setAll] = useState(false)
    const max = Math.max(1, ...rows.map(totalOf))
    const shown = all ? rows : rows.slice(0, TOP)
    return (
        <>
            <ul className="flex flex-col gap-3.5">
                {shown.map((row) => (
                    <li key={row.key}>
                        <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate" title={row.name}>
                                {row.href ? (
                                    <Link
                                        href={row.href}
                                        className="font-semibold text-gray-900 hover:text-primary hover:underline dark:text-gray-100"
                                    >
                                        {row.name}
                                    </Link>
                                ) : (
                                    <span className="font-semibold text-gray-900 dark:text-gray-100">{row.name}</span>
                                )}
                                {row.detail && (
                                    <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">{row.detail}</span>
                                )}
                            </span>
                            <span className="shrink-0 font-semibold text-gray-900 tabular-nums dark:text-gray-100">
                                {hoursLabel(totalOf(row))}
                            </span>
                        </div>
                        <Tooltip title={summary(row.name, row)} wrapperClass="block" className="text-xs">
                            <div
                                role="img"
                                aria-label={summary(row.name, row)}
                                tabIndex={0}
                                className="flex h-2.5 gap-0.5 rounded-r focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                style={{ width: `${(totalOf(row) / max) * 100}%` }}
                            >
                                {row.scoped > 0 && (
                                    <span
                                        className="h-full min-w-0.5 bg-primary last:rounded-r"
                                        style={{ flexGrow: row.scoped }}
                                    />
                                )}
                                {row.other > 0 && (
                                    <span
                                        className="h-full min-w-0.5 rounded-r bg-chart-other"
                                        style={{ flexGrow: row.other }}
                                    />
                                )}
                            </div>
                        </Tooltip>
                    </li>
                ))}
            </ul>
            {rows.length > TOP && (
                <Button size="xs" variant="plain" className="mt-3" onClick={() => setAll(!all)}>
                    {all ? `Show the top ${TOP}` : `Show all ${rows.length} ${what}`}
                </Button>
            )}
        </>
    )
}
