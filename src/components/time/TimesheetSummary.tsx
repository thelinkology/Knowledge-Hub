import { Fragment } from 'react'
import dayjs from 'dayjs'
import ScopeTag from './ScopeTag'
import { formatHours, sumMinutes, timesheetRows, weekDays } from '@/utils/timeTracking'
import classNames from '@/utils/classNames'
import type { TimeEntry } from '@/@types/time/TimeEntry'

interface TimesheetSummaryProps {
    /** The week's Monday */
    start: string
    entries: TimeEntry[]
}

/** Someone's week, to read: hours per task and day, with each task's descriptions and unscoped hours under it */
export default function TimesheetSummary({ start, entries }: TimesheetSummaryProps) {
    const days = weekDays(start)
    const rows = timesheetRows(entries)
    const cell = 'px-2 py-2 text-center tabular-nums'
    return (
        <div className="relative overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
            <table className="w-full min-w-[720px] text-sm">
                <thead>
                    <tr className="border-b border-gray-200 text-xs font-semibold text-gray-500 dark:border-gray-700 dark:text-gray-400">
                        <th scope="col" className="px-4 py-2.5 text-left">
                            Task
                        </th>
                        {days.map((day) => (
                            <th key={day} scope="col" className="w-16 px-2 py-2.5">
                                {dayjs(day).format('ddd D')}
                            </th>
                        ))}
                        <th scope="col" className="w-16 px-4 py-2.5 text-right">
                            Total
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map(({ task, cells, total }) => {
                        // What the approver can't see in the grid
                        const remarks = Object.values(cells)
                            .flat()
                            .filter((e) => e.note || !e.scoped)
                            .sort((a, b) => a.spentOn.localeCompare(b.spentOn))
                        return (
                            <Fragment key={task.id}>
                                <tr className="border-t border-gray-100 first:border-t-0 dark:border-gray-700/60">
                                    <th scope="row" className="px-4 py-2 text-left font-normal">
                                        <span className="block font-semibold text-gray-900 dark:text-gray-100">
                                            {task.title}
                                        </span>
                                        <span className="text-xs text-gray-500 dark:text-gray-400">
                                            {task.clientName} · {task.code}
                                        </span>
                                    </th>
                                    {days.map((day) => {
                                        const minutes = sumMinutes(cells[day] ?? [])
                                        return (
                                            <td key={day} className={classNames(cell, !minutes && 'text-gray-400')}>
                                                {minutes ? formatHours(minutes) : '–'}
                                            </td>
                                        )
                                    })}
                                    <td className="px-4 py-2 text-right font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                        {formatHours(total)}
                                    </td>
                                </tr>
                                {remarks.length > 0 && (
                                    <tr>
                                        <td colSpan={9} className="px-4 pb-3">
                                            <ul className="flex flex-col gap-1 text-xs text-gray-600 dark:text-gray-300">
                                                {remarks.map((e) => (
                                                    <li key={e.id} className="flex flex-wrap items-center gap-x-2">
                                                        <span className="w-24 shrink-0 text-gray-500 tabular-nums dark:text-gray-400">
                                                            {dayjs(e.spentOn).format('ddd')} {formatHours(e.minutes)}
                                                        </span>
                                                        {e.note && (
                                                            <span className="min-w-0 break-words">{e.note}</span>
                                                        )}
                                                        {!e.scoped && <ScopeTag scoped={false} />}
                                                    </li>
                                                ))}
                                            </ul>
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        )
                    })}
                </tbody>
                <tfoot>
                    <tr className="border-t border-gray-200 bg-gray-50 font-bold text-gray-900 dark:border-gray-700 dark:bg-gray-900/60 dark:text-gray-100">
                        <td className="px-4 py-2.5">Total</td>
                        {days.map((day) => {
                            const minutes = sumMinutes(entries.filter((e) => e.spentOn === day))
                            return (
                                <td key={day} className={classNames(cell, !minutes && 'font-normal text-gray-400')}>
                                    {minutes ? formatHours(minutes) : '–'}
                                </td>
                            )
                        })}
                        <td className="px-4 py-2.5 text-right text-primary tabular-nums">
                            {formatHours(sumMinutes(entries))}
                        </td>
                    </tr>
                </tfoot>
            </table>
        </div>
    )
}
