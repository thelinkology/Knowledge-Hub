'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Button from '@/components/ui/Button'
import Tag from '@/components/ui/Tag'
import UserAvatar from '@/components/shared/UserAvatar'
import {
    CalendarIcon,
    CloseIcon,
    CommentIcon,
    DurationIcon,
    EditIcon,
    FolderIcon,
    WarningIcon,
} from '@/configs/icons.config'
import { daysBetween } from '@/utils/calendar'
import { markdownToPlainText } from '@/utils/diagram'
import { formatDate, fromNow } from '@/utils/dates'
import { scheduleProgress, spanDays, workingDays, type GanttSpan } from '@/utils/gantt'
import classNames from '@/utils/classNames'
import { workStageBarClass } from '@/@types/workload/Workload'
import {
    taskKindLabel,
    taskKindTagClass,
    taskPriorityLabel,
    taskPriorityTagClass,
    taskStatusLabel,
    type ClientTask,
} from '@/@types/tasks/ClientTask'

interface GanttTaskCardProps {
    task: ClientTask
    span: GanttSpan | null
    today: string
    /** The bar (or row) it points at */
    anchor: DOMRect
    canManage: boolean
    onOpen: () => void
    onClose: () => void
}

const WIDTH = 360
const GAP = 10

/** Where the card goes: under the anchor (above when there's no room), kept inside the window */
function placeCard(anchor: DOMRect, height: number) {
    const left = Math.min(Math.max(anchor.left + anchor.width / 2 - WIDTH / 2, 12), window.innerWidth - WIDTH - 12)
    const below = anchor.bottom + GAP
    const top =
        below + height > window.innerHeight - 12 && anchor.top - GAP - height > 12 ? anchor.top - GAP - height : below
    return { left, top }
}

/**
 * A task's details beside its Gantt bar: status, dates and how far through its window it is, who's on it, and the
 * start of its description. Escape, a click elsewhere or scrolling closes it; "Open task" opens the full dialog.
 */
export default function GanttTaskCard({ task, span, today, anchor, canManage, onOpen, onClose }: GanttTaskCardProps) {
    const ref = useRef<HTMLDivElement | null>(null)
    const [place, setPlace] = useState<{ left: number; top: number } | null>(null)

    useLayoutEffect(() => {
        setPlace(placeCard(anchor, ref.current?.offsetHeight ?? 320))
    }, [anchor])

    useEffect(() => {
        ref.current?.focus()
        const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
        const onPointer = (event: PointerEvent) => {
            if (!ref.current?.contains(event.target as Node)) onClose()
        }
        document.addEventListener('keydown', onKey)
        document.addEventListener('pointerdown', onPointer)
        return () => {
            document.removeEventListener('keydown', onKey)
            document.removeEventListener('pointerdown', onPointer)
        }
    }, [onClose])

    const done = task.status === 'done'
    const overdue = !done && !!task.dueOn && task.dueOn < today
    const progress = span ? scheduleProgress(span, today, done) : 0
    const summary = markdownToPlainText(task.details).replace(/\s+/g, ' ').trim()

    let timing: string | null = null
    if (span && !done) {
        if (overdue) timing = `${daysBetween(task.dueOn as string, today)} days overdue`
        else if (today < span.start) timing = `Starts ${fromNow(span.start)}`
        else if (task.dueOn) {
            const left = daysBetween(today, task.dueOn)
            timing = left === 0 ? 'Due today' : `${left} ${left === 1 ? 'day' : 'days'} left`
        }
    }

    return (
        <div
            ref={ref}
            role="dialog"
            aria-label={`${task.code} ${task.title}`}
            tabIndex={-1}
            style={{ width: WIDTH, left: place?.left ?? -9999, top: place?.top ?? 0 }}
            className={classNames(
                'fixed z-50 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl outline-none dark:border-gray-700 dark:bg-gray-800',
                place && 'animate-rise-in',
            )}
        >
            <div className={classNames('h-1.5', workStageBarClass[task.status])} aria-hidden />
            <div className="p-4">
                <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-semibold text-gray-500 dark:text-gray-400">{task.code}</span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                                <span
                                    aria-hidden
                                    className={classNames('h-2 w-2 rounded-full', workStageBarClass[task.status])}
                                />
                                {taskStatusLabel[task.status]}
                            </span>
                            {task.kind !== 'task' && (
                                <Tag className={classNames('text-xs', taskKindTagClass[task.kind])}>
                                    {taskKindLabel[task.kind]}
                                </Tag>
                            )}
                            {task.priority !== 'normal' && (
                                <Tag className={classNames('text-xs', taskPriorityTagClass[task.priority])}>
                                    {taskPriorityLabel[task.priority]}
                                </Tag>
                            )}
                        </div>
                        <h4 className="text-base leading-snug font-bold text-gray-900 dark:text-gray-100">
                            {task.title}
                        </h4>
                    </div>
                    <Button size="xs" variant="plain" icon={<CloseIcon />} aria-label="Close" onClick={onClose} />
                </div>

                {span ? (
                    <div className="mt-4 rounded-xl bg-gray-50 p-3 dark:bg-gray-700/40">
                        <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="flex items-center gap-1.5 font-semibold text-gray-900 dark:text-gray-100">
                                <CalendarIcon aria-hidden className="text-gray-400" />
                                {span.milestone
                                    ? `Due ${formatDate(span.end)}`
                                    : span.start === span.end
                                      ? formatDate(span.start)
                                      : `${formatDate(span.start)} → ${formatDate(span.end)}`}
                            </span>
                            {!span.milestone && (
                                <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                                    <DurationIcon aria-hidden />
                                    {spanDays(span)}d · {workingDays(span)} working
                                </span>
                            )}
                        </div>
                        <div
                            className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-600"
                            role="progressbar"
                            aria-label="Time elapsed"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(progress * 100)}
                        >
                            <div
                                className={classNames(
                                    'h-full rounded-full transition-[width] duration-500',
                                    overdue ? 'bg-error' : workStageBarClass[task.status],
                                )}
                                style={{ width: `${progress * 100}%` }}
                            />
                        </div>
                        {(timing || done) && (
                            <p
                                className={classNames(
                                    'mt-1.5 flex items-center gap-1 text-xs font-semibold',
                                    overdue ? 'text-error' : done ? 'text-success' : 'text-gray-600 dark:text-gray-300',
                                )}
                            >
                                {overdue && <WarningIcon aria-hidden />}
                                {done ? 'Done' : timing}
                            </p>
                        )}
                    </div>
                ) : (
                    <p className="mt-4 rounded-xl bg-gray-50 p-3 text-sm text-gray-500 dark:bg-gray-700/40 dark:text-gray-400">
                        Not scheduled yet. {canManage ? 'Click its row on the timeline, or open it to set dates.' : ''}
                    </p>
                )}

                <dl className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 text-sm">
                    <dt className="text-gray-500 dark:text-gray-400">Assignees</dt>
                    <dd className="min-w-0">
                        {task.assignees.length ? (
                            <ul className="flex flex-wrap gap-1.5">
                                {task.assignees.map((a) => (
                                    <li
                                        key={a.id}
                                        className="flex items-center gap-1.5 rounded-full bg-gray-100 py-0.5 pr-2.5 pl-0.5 dark:bg-gray-700"
                                    >
                                        <UserAvatar userId={a.id} name={a.name} size={20} />
                                        <span className="truncate text-xs font-semibold">{a.name}</span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <span className="text-gray-400">Nobody yet</span>
                        )}
                    </dd>
                    {task.buildTag && (
                        <>
                            <dt className="text-gray-500 dark:text-gray-400">Build</dt>
                            <dd className="flex items-center gap-1.5 font-semibold">
                                <FolderIcon aria-hidden className="text-gray-400" /> {task.buildTag}
                            </dd>
                        </>
                    )}
                    <dt className="text-gray-500 dark:text-gray-400">Activity</dt>
                    <dd className="flex items-center gap-3 text-gray-600 dark:text-gray-300">
                        <span className="flex items-center gap-1">
                            <CommentIcon aria-hidden className="text-gray-400" /> {task.commentCount}
                        </span>
                        <span className="truncate text-xs text-gray-500 dark:text-gray-400">
                            Updated {fromNow(task.updatedAt)}
                            {task.updatedByName ? ` by ${task.updatedByName}` : ''}
                        </span>
                    </dd>
                </dl>

                {summary && (
                    <p className="mt-3 line-clamp-3 border-t border-gray-100 pt-3 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
                        {summary}
                    </p>
                )}

                <div className="mt-4 flex justify-end">
                    <Button size="sm" variant="solid" icon={<EditIcon />} onClick={onOpen}>
                        {canManage ? 'Open task' : 'View task'}
                    </Button>
                </div>
            </div>
        </div>
    )
}
