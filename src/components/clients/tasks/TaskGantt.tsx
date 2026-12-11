'use client'

import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent,
    type MouseEvent,
    type PointerEvent,
} from 'react'
import Button from '@/components/ui/Button'
import Segment from '@/components/ui/Segment'
import Switcher from '@/components/ui/Switcher'
import AvatarStack from '@/components/shared/AvatarStack'
import EmptyState from '@/components/shared/EmptyState'
import GanttTaskCard from './GanttTaskCard'
import { ExpandIcon, FitViewIcon, GanttIcon, WarningIcon } from '@/configs/icons.config'
import { addDays, daysBetween } from '@/utils/calendar'
import {
    datesAfterDrag,
    dragSpan,
    GANTT_DAY_WIDTH,
    ganttRange,
    monthCells,
    scheduleProgress,
    spanDays,
    taskSpan,
    weekCells,
    type GanttDragMode,
    type GanttSpan,
    type GanttZoom,
} from '@/utils/gantt'
import { formatDate } from '@/utils/dates'
import classNames from '@/utils/classNames'
import { workStageBarClass } from '@/@types/workload/Workload'
import { TASK_STATUSES, taskStatusLabel, type ClientTask, type TaskStatus } from '@/@types/tasks/ClientTask'

interface TaskGanttProps {
    tasks: ClientTask[]
    /** YYYY-MM-DD */
    today: string
    canManage: boolean
    onOpen: (task: ClientTask) => void
    /** New dates from a drag (or a click on an unscheduled row); throws to put the bar back */
    onReschedule: (task: ClientTask, dates: { startsOn: string | null; dueOn: string | null }) => Promise<void>
}

const ROW = 44
/** The task list's width; the timeline scrolls beside it */
const LEFT_WIDTH = 400
const HEADER = 56
const ZOOMS: { value: GanttZoom; label: string }[] = [
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
    { value: 'quarter', label: 'Quarter' },
]

/** The bar's fill: a soft tint of the status colour, with a solid edge */
const barTint: Record<TaskStatus, string> = {
    todo: 'bg-gray-100 border-gray-300 dark:bg-gray-700 dark:border-gray-500',
    in_progress: 'bg-primary-subtle border-primary',
    in_review: 'bg-warning-subtle border-warning',
    done: 'bg-success-subtle border-success',
}

interface Drag {
    taskId: string
    mode: GanttDragMode
    x: number
    delta: number
    moved: boolean
}

type Row =
    { kind: 'task'; task: ClientTask; span: GanttSpan | null } | { kind: 'section'; label: string; count: number }

/**
 * The task board as a Gantt chart: the tasks on the left (status, name, start, due), their bars on a timeline on
 * the right, with months and ISO weeks along the top and a line for today. Clicking a bar shows the task's
 * details; the team drags a bar to move it, or its ends to change the dates, and clicks an unscheduled task's
 * row to schedule it there.
 */
export default function TaskGantt({ tasks, today, canManage, onOpen, onReschedule }: TaskGanttProps) {
    const scroller = useRef<HTMLDivElement | null>(null)
    const [zoom, setZoom] = useState<GanttZoom>('week')
    const [showDone, setShowDone] = useState(true)
    const [unscheduledOpen, setUnscheduledOpen] = useState(true)
    const [selected, setSelected] = useState<{ taskId: string; anchor: DOMRect } | null>(null)
    const [drag, setDrag] = useState<Drag | null>(null)
    const dragRef = useRef<Drag | null>(null)
    const dayWidth = GANTT_DAY_WIDTH[zoom]

    const visible = useMemo(() => tasks.filter((t) => showDone || t.status !== 'done'), [tasks, showDone])
    const { rows, range } = useMemo(() => {
        const placed = visible.map((task) => ({ task, span: taskSpan(task) }))
        const scheduled = placed
            .filter((p): p is { task: ClientTask; span: GanttSpan } => !!p.span)
            .sort(
                (a, b) =>
                    a.span.start.localeCompare(b.span.start) ||
                    a.span.end.localeCompare(b.span.end) ||
                    a.task.number - b.task.number,
            )
        const unscheduled = placed.filter((p) => !p.span).sort((a, b) => a.task.number - b.task.number)
        const list: Row[] = scheduled.map((p) => ({ kind: 'task', ...p }))
        if (unscheduled.length) {
            list.push({ kind: 'section', label: 'Not scheduled', count: unscheduled.length })
            if (unscheduledOpen) list.push(...unscheduled.map((p) => ({ kind: 'task' as const, ...p })))
        }
        return {
            rows: list,
            range: ganttRange(
                scheduled.map((p) => p.span),
                today,
                zoom,
            ),
        }
    }, [visible, today, zoom, unscheduledOpen])

    const months = useMemo(() => monthCells(range), [range])
    const weeks = useMemo(() => weekCells(range), [range])
    const width = range.days * dayWidth
    const todayLeft = daysBetween(range.start, today) * dayWidth

    /** Scrolls the timeline so `day` sits `align` of the way across the visible part (0 = left edge) */
    const scrollToDay = useCallback(
        (day: string, smooth = true, align = 0.35) => {
            const el = scroller.current
            if (!el) return
            el.scrollTo({
                left: Math.max(daysBetween(range.start, day) * dayWidth - (el.clientWidth - LEFT_WIDTH) * align, 0),
                behavior: smooth ? 'smooth' : 'auto',
            })
        },
        [range.start, dayWidth],
    )

    // Opens on today; a new zoom keeps today in view, and "Fit" brings the first task to the left edge. A save
    // that changes the range doesn't jump the chart around.
    const [focus, setFocus] = useState<string | null>(null)
    const scrolledFor = useRef('')
    useLayoutEffect(() => {
        const key = `${zoom}|${focus ?? ''}`
        if (scrolledFor.current === key) return
        scrolledFor.current = key
        if (focus) scrollToDay(focus, false, 0)
        else scrollToDay(today, false)
    }, [zoom, focus, scrollToDay, today])

    // The details card is placed from the bar's position, so it goes when the chart scrolls
    useEffect(() => {
        const el = scroller.current
        if (!selected || !el) return
        const close = () => setSelected(null)
        el.addEventListener('scroll', close, { passive: true })
        window.addEventListener('resize', close)
        return () => {
            el.removeEventListener('scroll', close)
            window.removeEventListener('resize', close)
        }
    }, [selected])

    /** Fits every scheduled task into the visible width with the closest zoom */
    const fit = () => {
        const el = scroller.current
        const spans = rows.flatMap((r) => (r.kind === 'task' && r.span ? [r.span] : []))
        if (!el || !spans.length) return
        const first = spans.reduce((m, s) => (s.start < m ? s.start : m), spans[0].start)
        const last = spans.reduce((m, s) => (s.end > m ? s.end : m), spans[0].end)
        const needed = daysBetween(first, last) + 14
        const available = el.clientWidth - LEFT_WIDTH
        const best = ZOOMS.map((z) => z.value).find((z) => needed * GANTT_DAY_WIDTH[z] <= available) ?? 'quarter'
        setZoom(best)
        setFocus(addDays(first, -3))
    }

    // ── Dragging a bar ──
    const startDrag = (event: PointerEvent, task: ClientTask, mode: GanttDragMode) => {
        if (event.button !== 0) return
        event.stopPropagation()
        if (canManage) event.currentTarget.setPointerCapture(event.pointerId)
        const next = { taskId: task.id, mode, x: event.clientX, delta: 0, moved: false }
        dragRef.current = next
        setDrag(next)
    }
    const moveDrag = (event: PointerEvent) => {
        const current = dragRef.current
        if (!current || !canManage) return
        const dx = event.clientX - current.x
        const delta = Math.round(dx / dayWidth)
        if (delta === current.delta && current.moved) return
        const next = { ...current, delta, moved: current.moved || Math.abs(dx) > 3 }
        dragRef.current = next
        setDrag(next)
    }
    const endDrag = (event: PointerEvent, task: ClientTask, span: GanttSpan) => {
        const current = dragRef.current
        dragRef.current = null
        setDrag(null)
        if (!current) return
        if (!current.moved) {
            setSelected({ taskId: task.id, anchor: (event.currentTarget as HTMLElement).getBoundingClientRect() })
            return
        }
        if (current.delta) void onReschedule(task, datesAfterDrag(task, dragSpan(span, current.mode, current.delta)))
    }

    const scheduleAt = (event: MouseEvent<HTMLDivElement>, task: ClientTask) => {
        if (!canManage) return
        const x = event.clientX - event.currentTarget.getBoundingClientRect().left
        const day = addDays(range.start, Math.floor(x / dayWidth))
        void onReschedule(task, { startsOn: day, dueOn: addDays(day, 4) })
    }

    const selectedTask = selected ? tasks.find((t) => t.id === selected.taskId) : undefined

    if (!tasks.length) {
        return (
            <EmptyState
                icon={<GanttIcon />}
                title="No tasks yet"
                description="Add a task with a start and due date and it appears here as a bar."
            />
        )
    }

    return (
        <div>
            <div className="mb-3 flex flex-wrap items-center gap-3">
                <Segment
                    size="sm"
                    value={zoom}
                    onChange={(value) => {
                        if (typeof value !== 'string' || !value) return
                        setFocus(null)
                        setZoom(value as GanttZoom)
                    }}
                    aria-label="Zoom"
                >
                    {ZOOMS.map((z) => (
                        <Segment.Item key={z.value} value={z.value} type="button">
                            {z.label}
                        </Segment.Item>
                    ))}
                </Segment>
                <Button
                    size="sm"
                    onClick={() => {
                        setFocus(null)
                        scrollToDay(today)
                    }}
                >
                    Today
                </Button>
                <Button size="sm" icon={<FitViewIcon />} onClick={fit}>
                    Fit
                </Button>
                <label className="flex items-center gap-2 text-sm font-semibold">
                    <Switcher checked={showDone} onChange={(checked) => setShowDone(checked)} />
                    Show done
                </label>
                <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs lg:ml-auto" aria-label="Legend">
                    {TASK_STATUSES.map((status) => (
                        <li key={status} className="flex items-center gap-1.5">
                            <span
                                aria-hidden
                                className={classNames('h-2.5 w-2.5 rounded-sm', workStageBarClass[status])}
                            />
                            {taskStatusLabel[status]}
                        </li>
                    ))}
                    <li className="flex items-center gap-1.5">
                        <span aria-hidden className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-gray-500" />
                        Due date only
                    </li>
                </ul>
            </div>

            <div
                ref={scroller}
                className="relative max-h-[70vh] overflow-auto rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
            >
                <div className="flex" style={{ width: LEFT_WIDTH + width }}>
                    {/* ── The task list (stays put while the timeline scrolls sideways) ── */}
                    <div
                        className="sticky left-0 z-20 shrink-0 border-r border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
                        style={{ width: LEFT_WIDTH }}
                    >
                        <div
                            className="sticky top-0 z-10 grid grid-cols-[1fr_76px_76px] items-end border-b border-gray-200 bg-white px-4 pb-2 text-xs font-semibold text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400"
                            style={{ height: HEADER }}
                        >
                            <span>Name</span>
                            <span>Start</span>
                            <span>Due</span>
                        </div>
                        {rows.map((row) =>
                            row.kind === 'section' ? (
                                <button
                                    key="section"
                                    type="button"
                                    onClick={() => setUnscheduledOpen(!unscheduledOpen)}
                                    aria-expanded={unscheduledOpen}
                                    className="flex w-full items-center gap-2 border-b border-gray-100 bg-gray-50 px-4 text-left text-xs font-bold tracking-wide text-gray-500 uppercase hover:text-primary dark:border-gray-800 dark:bg-gray-800/60 dark:text-gray-400"
                                    style={{ height: ROW }}
                                >
                                    <ExpandIcon
                                        aria-hidden
                                        className={classNames('transition-transform', !unscheduledOpen && '-rotate-90')}
                                    />
                                    {row.label} ({row.count})
                                </button>
                            ) : (
                                <TaskListRow
                                    key={row.task.id}
                                    task={row.task}
                                    today={today}
                                    selected={selected?.taskId === row.task.id}
                                    onSelect={(anchor) => setSelected({ taskId: row.task.id, anchor })}
                                />
                            ),
                        )}
                    </div>

                    {/* ── The timeline ── */}
                    <div className="relative shrink-0" style={{ width }}>
                        <div
                            className="sticky top-0 z-10 border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
                            style={{ height: HEADER }}
                        >
                            <div className="relative h-6">
                                {months.map((m) => (
                                    <span
                                        key={m.key}
                                        className="absolute top-0 flex h-full items-center truncate border-l border-gray-200 px-2 text-xs font-bold text-gray-700 dark:border-gray-700 dark:text-gray-200"
                                        style={{ left: m.offset * dayWidth, width: m.length * dayWidth }}
                                    >
                                        {m.label}
                                    </span>
                                ))}
                            </div>
                            <div className="relative h-[30px]">
                                {weeks.map((w) => (
                                    <span
                                        key={w.key}
                                        className="absolute top-0 flex h-full items-center gap-1.5 truncate border-l border-gray-100 px-2 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400"
                                        style={{ left: w.offset * dayWidth, width: w.length * dayWidth }}
                                    >
                                        {zoom !== 'quarter' && <span className="font-semibold">{w.label}</span>}
                                        {zoom === 'week' ? w.days : zoom === 'month' ? w.days : w.label}
                                    </span>
                                ))}
                                <span
                                    className="absolute -bottom-px z-10 -translate-x-1/2 rounded-full bg-error px-1.5 text-[10px] leading-4 font-bold text-white"
                                    style={{ left: todayLeft + dayWidth / 2 }}
                                >
                                    Today
                                </span>
                            </div>
                        </div>

                        {/* Week lines, weekends and today, behind every row */}
                        <div
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0 bottom-0"
                            style={{ top: HEADER }}
                        >
                            {weeks.map((w) => (
                                <span
                                    key={w.key}
                                    className="absolute inset-y-0 border-l border-gray-100 dark:border-gray-800"
                                    style={{ left: w.offset * dayWidth }}
                                />
                            ))}
                            {zoom !== 'quarter' &&
                                weeks.map((w) => (
                                    <span
                                        key={`we-${w.key}`}
                                        className="absolute inset-y-0 bg-gray-50 dark:bg-gray-800/40"
                                        style={{ left: (w.offset + 5) * dayWidth, width: 2 * dayWidth }}
                                    />
                                ))}
                            <span
                                className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-error opacity-60"
                                style={{ left: todayLeft + dayWidth / 2 }}
                            />
                        </div>

                        {rows.map((row) =>
                            row.kind === 'section' ? (
                                <div
                                    key="section"
                                    className="relative border-b border-gray-100 bg-gray-50 dark:border-gray-800 dark:bg-gray-800/30"
                                    style={{ height: ROW }}
                                />
                            ) : (
                                <div
                                    key={row.task.id}
                                    className={classNames(
                                        'group/row relative border-b border-gray-100 dark:border-gray-800',
                                        selected?.taskId === row.task.id && 'bg-primary-subtle',
                                        !row.span && canManage && 'cursor-copy',
                                    )}
                                    style={{ height: ROW }}
                                    onClick={!row.span ? (event) => scheduleAt(event, row.task) : undefined}
                                    title={!row.span && canManage ? 'Click to schedule it from this day' : undefined}
                                >
                                    {row.span && (
                                        <GanttBar
                                            task={row.task}
                                            span={
                                                drag?.taskId === row.task.id && drag.moved
                                                    ? dragSpan(row.span, drag.mode, drag.delta)
                                                    : row.span
                                            }
                                            rangeStart={range.start}
                                            dayWidth={dayWidth}
                                            today={today}
                                            dragging={drag?.taskId === row.task.id && drag.moved}
                                            selected={selected?.taskId === row.task.id}
                                            canManage={canManage}
                                            onPointerDown={(event, mode) => startDrag(event, row.task, mode)}
                                            onPointerMove={moveDrag}
                                            onPointerUp={(event) => endDrag(event, row.task, row.span as GanttSpan)}
                                            onKeyOpen={(anchor) => setSelected({ taskId: row.task.id, anchor })}
                                        />
                                    )}
                                    {!row.span && canManage && (
                                        <span className="pointer-events-none absolute inset-y-0 left-3 hidden items-center text-xs text-gray-400 group-hover/row:flex">
                                            Click a day to schedule {row.task.code}
                                        </span>
                                    )}
                                </div>
                            ),
                        )}
                    </div>
                </div>
            </div>
            {canManage && (
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    Click a bar for its details. Drag it to move the task, or drag its ends to change the start or due
                    date.
                </p>
            )}

            {selected && selectedTask && (
                <GanttTaskCard
                    task={selectedTask}
                    span={taskSpan(selectedTask)}
                    today={today}
                    anchor={selected.anchor}
                    canManage={canManage}
                    onOpen={() => {
                        setSelected(null)
                        onOpen(selectedTask)
                    }}
                    onClose={() => setSelected(null)}
                />
            )}
        </div>
    )
}

/** A task in the list: status dot, code and name (opens its details), start and due */
function TaskListRow({
    task,
    today,
    selected,
    onSelect,
}: {
    task: ClientTask
    today: string
    selected: boolean
    onSelect: (anchor: DOMRect) => void
}) {
    const overdue = task.status !== 'done' && !!task.dueOn && task.dueOn < today
    return (
        <div
            className={classNames(
                'grid grid-cols-[1fr_76px_76px] items-center border-b border-gray-100 px-4 text-sm dark:border-gray-800',
                selected && 'bg-primary-subtle',
            )}
            style={{ height: ROW }}
        >
            <button
                type="button"
                onClick={(event) => onSelect(event.currentTarget.getBoundingClientRect())}
                className="flex min-w-0 items-center gap-2 pr-2 text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
            >
                <span
                    aria-hidden
                    className={classNames('h-2.5 w-2.5 shrink-0 rounded-full', workStageBarClass[task.status])}
                />
                <span className="sr-only">{taskStatusLabel[task.status]}:</span>
                <span className="shrink-0 text-xs font-semibold text-gray-400">{task.code}</span>
                <span
                    className={classNames(
                        'truncate font-semibold text-gray-900 dark:text-gray-100',
                        task.status === 'done' && 'text-gray-500 line-through decoration-gray-300 dark:text-gray-400',
                    )}
                    title={task.title}
                >
                    {task.title}
                </span>
            </button>
            <span className="text-xs text-gray-600 tabular-nums dark:text-gray-300">
                {task.startsOn ? formatDate(task.startsOn).replace(/ \d{4}$/, '') : '—'}
            </span>
            <span
                className={classNames(
                    'flex items-center gap-1 text-xs tabular-nums',
                    overdue ? 'font-semibold text-error' : 'text-gray-600 dark:text-gray-300',
                )}
            >
                {overdue && <WarningIcon aria-label="Overdue" />}
                {task.dueOn ? formatDate(task.dueOn).replace(/ \d{4}$/, '') : '—'}
            </span>
        </div>
    )
}

interface GanttBarProps {
    task: ClientTask
    span: GanttSpan
    rangeStart: string
    dayWidth: number
    today: string
    dragging: boolean
    selected: boolean
    canManage: boolean
    onPointerDown: (event: PointerEvent, mode: GanttDragMode) => void
    onPointerMove: (event: PointerEvent) => void
    onPointerUp: (event: PointerEvent) => void
    onKeyOpen: (anchor: DOMRect) => void
}

/** One task on the timeline: a tinted bar (how far through its window today is, shaded in) or a diamond */
function GanttBar({
    task,
    span,
    rangeStart,
    dayWidth,
    today,
    dragging,
    selected,
    canManage,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onKeyOpen,
}: GanttBarProps) {
    const left = daysBetween(rangeStart, span.start) * dayWidth
    const barWidth = spanDays(span) * dayWidth
    const done = task.status === 'done'
    const overdue = !done && !!task.dueOn && task.dueOn < today
    const progress = scheduleProgress(span, today, done)
    const label = `${task.code} ${task.title}, ${taskStatusLabel[task.status]}, ${
        span.milestone ? `due ${formatDate(span.end)}` : `${formatDate(span.start)} to ${formatDate(span.end)}`
    }`
    const handlers = {
        onPointerMove,
        onPointerUp,
        onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onKeyOpen(event.currentTarget.getBoundingClientRect())
            }
        },
    }

    return (
        <>
            {span.milestone ? (
                <button
                    type="button"
                    aria-label={label}
                    title={label}
                    className={classNames(
                        'absolute top-1/2 z-[1] h-4 w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[3px] shadow-sm ring-2 ring-white transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:ring-gray-900',
                        overdue ? 'bg-error' : workStageBarClass[task.status],
                        canManage ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                        (selected || dragging) && 'scale-125',
                    )}
                    style={{ left: left + dayWidth / 2 }}
                    onPointerDown={(event) => onPointerDown(event, 'move')}
                    {...handlers}
                />
            ) : (
                <div
                    role="button"
                    tabIndex={0}
                    aria-label={label}
                    title={label}
                    className={classNames(
                        'group/bar absolute top-2 bottom-2 z-[1] overflow-hidden rounded-lg border border-l-4 shadow-xs transition-shadow select-none hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                        barTint[task.status],
                        overdue && 'border-error',
                        canManage ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                        dragging && 'opacity-90 shadow-lg ring-2 ring-primary',
                        selected && 'ring-2 ring-primary',
                    )}
                    style={{ left: left + 1, width: Math.max(barWidth - 2, 8) }}
                    onPointerDown={(event) => onPointerDown(event, 'move')}
                    {...handlers}
                >
                    {/* How much of the task's window has gone by */}
                    <span
                        aria-hidden
                        className={classNames(
                            'absolute inset-y-0 left-0 opacity-25',
                            overdue ? 'bg-error' : workStageBarClass[task.status],
                        )}
                        style={{ width: `${progress * 100}%` }}
                    />
                    {barWidth > 90 && (
                        <span className="relative flex h-full items-center truncate px-2 text-xs font-semibold text-gray-800 dark:text-gray-100">
                            {spanDays(span)}d
                        </span>
                    )}
                    {canManage && (
                        <>
                            <span
                                aria-hidden
                                className="absolute inset-y-0 left-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100"
                                onPointerDown={(event) => onPointerDown(event, 'start')}
                            >
                                <span className="absolute inset-y-1.5 left-0.5 w-1 rounded-full bg-gray-400" />
                            </span>
                            <span
                                aria-hidden
                                className="absolute inset-y-0 right-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100"
                                onPointerDown={(event) => onPointerDown(event, 'end')}
                            >
                                <span className="absolute inset-y-1.5 right-0.5 w-1 rounded-full bg-gray-400" />
                            </span>
                        </>
                    )}
                </div>
            )}

            {/* Beside the bar: who's on it and its name */}
            <span
                className="pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center gap-2 whitespace-nowrap"
                style={{ left: left + (span.milestone ? dayWidth / 2 + 14 : barWidth + 8) }}
            >
                {task.assignees.length > 0 && <AvatarStack people={task.assignees} max={3} size={22} />}
                <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                    {task.code} {task.title}
                </span>
                {dragging && (
                    <span className="rounded-md bg-gray-900 px-1.5 py-0.5 text-[11px] font-semibold text-white dark:bg-gray-100 dark:text-gray-900">
                        {span.milestone ? formatDate(span.end) : `${formatDate(span.start)} → ${formatDate(span.end)}`}
                    </span>
                )}
            </span>
        </>
    )
}
