'use client'

import Tooltip from '@/components/ui/Tooltip'
import type { PersonWorkload } from '@/utils/workload'

interface WorkloadChartProps {
    people: PersonWorkload[]
}

/** Round the axis up to 5, 10, 20, 50 … so the gridlines fall on whole numbers */
function axisMax(max: number) {
    if (max <= 5) return 5
    const step = 10 ** Math.floor(Math.log10(max))
    for (const nice of [1, 2, 5, 10]) if (nice * step >= max) return nice * step
    return 10 * step
}

const TICKS = 5

/**
 * The team's work as one bar per person: not done, then done, so the length is everything they hold and the blue
 * part what is still open. Busiest first. Each row's numbers are written at its end, and hovering a row repeats them.
 */
export default function WorkloadChart({ people }: WorkloadChartProps) {
    const rows = [...people]
        .filter((p) => p.notDone + p.done > 0)
        .sort((a, b) => b.notDone - a.notDone || b.done - a.done || a.name.localeCompare(b.name))
    const max = axisMax(Math.max(1, ...rows.map((p) => p.notDone + p.done)))
    const ticks = Array.from({ length: TICKS + 1 }, (_, i) => (max / TICKS) * i)

    if (rows.length === 0)
        return <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">Nothing assigned yet.</p>

    return (
        <figure>
            <ul className="mb-4 flex gap-4 text-xs" aria-label="Legend">
                <li className="flex items-center gap-1.5">
                    <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-primary" /> Not done
                </li>
                <li className="flex items-center gap-1.5">
                    <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-success" /> Done (last 90 days)
                </li>
            </ul>
            <div className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-x-3 gap-y-2.5 sm:grid-cols-[minmax(0,12rem)_1fr_auto]">
                {rows.map((p) => {
                    const total = p.notDone + p.done
                    const summary = `${p.name}: ${p.notDone} not done, ${p.done} done${p.overdue.length ? `, ${p.overdue.length} overdue` : ''}`
                    return (
                        <div key={p.personId ?? 'unassigned'} className="contents">
                            <span
                                className="truncate text-right text-sm font-semibold text-gray-900 dark:text-gray-100"
                                title={p.name}
                            >
                                {p.name}
                            </span>
                            <Tooltip title={summary} wrapperClass="relative block h-5" className="text-xs">
                                <div className="relative h-5" role="img" aria-label={summary}>
                                    <div aria-hidden className="pointer-events-none absolute inset-0 flex">
                                        {ticks.slice(1).map((t) => (
                                            <span
                                                key={t}
                                                className="absolute inset-y-0 border-l border-gray-100 dark:border-gray-700"
                                                style={{ left: `${(t / max) * 100}%` }}
                                            />
                                        ))}
                                    </div>
                                    <div
                                        className="relative flex h-full gap-0.5"
                                        style={{ width: `${(total / max) * 100}%` }}
                                    >
                                        {p.notDone > 0 && (
                                            <span
                                                className="h-full rounded-l-sm bg-primary last:rounded-r"
                                                style={{ flexGrow: p.notDone }}
                                            />
                                        )}
                                        {p.done > 0 && (
                                            <span
                                                className="h-full rounded-r bg-success first:rounded-l-sm"
                                                style={{ flexGrow: p.done }}
                                            />
                                        )}
                                    </div>
                                </div>
                            </Tooltip>
                            <span className="text-sm tabular-nums text-gray-600 dark:text-gray-300" aria-hidden>
                                <span className="font-semibold text-gray-900 dark:text-gray-100">{p.notDone}</span>
                                <span className="text-gray-400"> / {total}</span>
                            </span>
                        </div>
                    )
                })}
                <span />
                <div aria-hidden className="relative h-4 text-xs text-gray-500 dark:text-gray-400">
                    {ticks.map((t) => (
                        <span
                            key={t}
                            className="absolute -translate-x-1/2 tabular-nums"
                            style={{ left: `${(t / max) * 100}%` }}
                        >
                            {t}
                        </span>
                    ))}
                </div>
                <span />
            </div>
            <figcaption className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                Items assigned to several people count for each of them. The number at the end of each bar is not done
                out of the total.
            </figcaption>
        </figure>
    )
}
