'use client'

import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import Button from '@/components/ui/Button'
import Dropdown from '@/components/ui/Dropdown'
import Tag from '@/components/ui/Tag'
import UserAvatar from '@/components/shared/UserAvatar'
import {
    AddIcon,
    CalendarIcon,
    CommentIcon,
    MoreIcon,
    MoveRightIcon,
    PreviewIcon,
    SubtasksIcon,
} from '@/configs/icons.config'
import { dropIndex, taskColumns, type SubtaskProgress } from '@/utils/taskBoard'
import { formatDate } from '@/utils/dates'
import classNames from '@/utils/classNames'
import {
    TASK_STATUSES,
    taskKindLabel,
    taskKindTagClass,
    taskPriorityLabel,
    taskPriorityTagClass,
    taskStatusLabel,
    type ClientTask,
    type TaskStatus,
} from '@/@types/tasks/ClientTask'

interface TaskBoardProps {
    tasks: ClientTask[]
    /** How many of each main task's subtasks are done (subtasks have no card of their own) */
    progress: Map<string, SubtaskProgress>
    canManage: boolean
    onOpen: (task: ClientTask) => void
    onAdd: (status: TaskStatus) => void
    onAddSubtask: (task: ClientTask) => void
    /**
     * A card dropped at `index` of `status` (0 = top), counted without the card itself; `how` = dragged, or moved
     * with the card's "…" menu (to the bottom of the column: the way without a mouse)
     */
    onMove: (task: ClientTask, status: TaskStatus, index: number, how: 'drag' | 'menu') => void
}

interface Dragging {
    task: ClientTask
    index: number
}

const todayIso = () => new Date().toISOString().slice(0, 10)

/** A card's "…" menu: open it, or (editors) add a subtask or move it to another column without dragging */
function TaskCardMenu({
    task,
    canMove,
    onOpen,
    onAddSubtask,
    onMoveTo,
}: {
    task: ClientTask
    canMove: boolean
    onOpen: () => void
    onAddSubtask: () => void
    onMoveTo: (status: TaskStatus) => void
}) {
    const item = (icon: ReactNode, label: string) => (
        <span className="flex items-center gap-2">
            <span aria-hidden className="text-lg">
                {icon}
            </span>
            {label}
        </span>
    )
    return (
        <Dropdown
            placement="bottom-end"
            renderTitle={
                <Button
                    size="xs"
                    variant="plain"
                    icon={<MoreIcon />}
                    aria-label={`Actions for ${task.code}`}
                    title="Actions"
                />
            }
        >
            <Dropdown.Item eventKey="open" onClick={onOpen}>
                {item(<PreviewIcon />, 'Open')}
            </Dropdown.Item>
            {canMove && (
                <Dropdown.Item eventKey="add-subtask" onClick={onAddSubtask}>
                    {item(<SubtasksIcon />, 'Add a subtask')}
                </Dropdown.Item>
            )}
            {canMove &&
                TASK_STATUSES.filter((status) => status !== task.status).map((status) => (
                    <Dropdown.Item key={status} eventKey={`move-${status}`} onClick={() => onMoveTo(status)}>
                        {item(<MoveRightIcon />, `Move to ${taskStatusLabel[status]}`)}
                    </Dropdown.Item>
                ))}
        </Dropdown>
    )
}

function TaskCard({
    task,
    progress,
    draggable,
    dragging,
    onOpen,
    onAddSubtask,
    onMoveTo,
    onDragStart,
    onDragEnd,
}: {
    task: ClientTask
    progress?: SubtaskProgress
    draggable: boolean
    dragging: boolean
    onOpen: () => void
    onAddSubtask: () => void
    onMoveTo: (status: TaskStatus) => void
    onDragStart: (event: DragEvent) => void
    onDragEnd: () => void
}) {
    const overdue = !!task.dueOn && task.status !== 'done' && task.dueOn < todayIso()
    const shown = task.assignees.slice(0, 4)
    return (
        <div data-task-card className="relative">
            <button
                type="button"
                draggable={draggable}
                onDragStart={onDragStart}
                onDragEnd={onDragEnd}
                onClick={onOpen}
                aria-label={`${task.code} ${task.title}: open`}
                className={classNames(
                    'block w-full rounded-xl border border-gray-200 bg-white p-4 pr-10 text-left shadow-xs transition hover:border-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:border-gray-700 dark:bg-gray-800',
                    draggable && 'cursor-grab active:cursor-grabbing',
                    dragging && 'opacity-40',
                )}
            >
                <span className="mb-1 block text-xs font-semibold text-gray-400">{task.code}</span>
                <span className="block font-semibold text-gray-900 dark:text-gray-100">{task.title}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">
                    <Tag className={taskKindTagClass[task.kind]}>{taskKindLabel[task.kind]}</Tag>
                    {task.priority !== 'normal' && (
                        <Tag className={taskPriorityTagClass[task.priority]}>{taskPriorityLabel[task.priority]}</Tag>
                    )}
                    {task.buildTag && (
                        <Tag className="border-transparent bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                            Build {task.buildTag}
                        </Tag>
                    )}
                </span>
                <span className="mt-3 flex items-center justify-between gap-2">
                    <span className="flex -space-x-2">
                        {shown.map((a) => (
                            <span
                                key={a.id}
                                title={a.name}
                                className="rounded-full ring-2 ring-white dark:ring-gray-800"
                            >
                                <UserAvatar userId={a.id} name={a.name} size={26} />
                            </span>
                        ))}
                        {task.assignees.length > shown.length && (
                            <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-gray-200 text-[10px] font-semibold ring-2 ring-white dark:bg-gray-600 dark:ring-gray-800">
                                +{task.assignees.length - shown.length}
                            </span>
                        )}
                    </span>
                    <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs whitespace-nowrap text-gray-500 dark:text-gray-400">
                        {task.dueOn && (
                            <span
                                className={classNames('flex items-center gap-1', overdue && 'font-semibold text-error')}
                            >
                                <CalendarIcon aria-hidden />
                                {formatDate(task.dueOn)}
                                {overdue && <span className="sr-only">(overdue)</span>}
                            </span>
                        )}
                        {progress && (
                            <span
                                className={classNames(
                                    'relative flex items-center gap-1 tabular-nums',
                                    progress.done === progress.total && 'text-success',
                                )}
                                title={`${progress.done} of ${progress.total} subtasks done`}
                            >
                                <SubtasksIcon aria-hidden />
                                {progress.done}/{progress.total}
                                <span className="sr-only">subtasks done</span>
                            </span>
                        )}
                        {task.commentCount > 0 && (
                            <span className="flex items-center gap-1">
                                <CommentIcon aria-hidden />
                                {task.commentCount}
                                <span className="sr-only">comments</span>
                            </span>
                        )}
                    </span>
                </span>
            </button>
            <span className="absolute top-2 right-2">
                <TaskCardMenu
                    task={task}
                    canMove={draggable}
                    onOpen={onOpen}
                    onAddSubtask={onAddSubtask}
                    onMoveTo={onMoveTo}
                />
            </span>
        </div>
    )
}

/**
 * The four columns of a client's tasks. Cards are dragged within and between columns (the drop line shows
 * where); without a mouse, a card's "…" menu moves it to the bottom of another column. Subtasks show as a count on
 * their main task's card.
 */
export default function TaskBoard({ tasks, progress, canManage, onOpen, onAdd, onAddSubtask, onMove }: TaskBoardProps) {
    const columns = taskColumns(tasks)
    const [dragging, setDragging] = useState<Dragging | null>(null)
    const [over, setOver] = useState<{ status: TaskStatus; index: number } | null>(null)
    const columnRefs = useRef<Partial<Record<TaskStatus, HTMLDivElement | null>>>({})

    /** Where in the column the pointer is: before the first card whose middle is below it */
    const indexAt = (status: TaskStatus, clientY: number) => {
        const cards = [...(columnRefs.current[status]?.querySelectorAll('[data-task-card]') ?? [])]
        const index = cards.findIndex((card) => {
            const box = card.getBoundingClientRect()
            return clientY < box.top + box.height / 2
        })
        return index === -1 ? cards.length : index
    }

    const onDragOver = (status: TaskStatus) => (event: DragEvent) => {
        if (!dragging) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        const index = indexAt(status, event.clientY)
        if (over?.status !== status || over.index !== index) setOver({ status, index })
    }

    const onDrop = (status: TaskStatus) => (event: DragEvent) => {
        event.preventDefault()
        if (!dragging) return
        const index = dropIndex(dragging.task.status, dragging.index, status, indexAt(status, event.clientY))
        const unchanged = dragging.task.status === status && dragging.index === index
        setDragging(null)
        setOver(null)
        if (!unchanged) onMove(dragging.task, status, index, 'drag')
    }

    return (
        <div className="flex gap-4 overflow-x-auto pb-2">
            {TASK_STATUSES.map((status) => {
                const column = columns[status]
                const showLine = (index: number) => over?.status === status && over.index === index
                return (
                    <section
                        key={status}
                        aria-label={`${taskStatusLabel[status]}: ${column.length} tasks`}
                        className="flex w-72 shrink-0 flex-col rounded-2xl bg-gray-50 p-3 lg:w-auto lg:min-w-64 lg:flex-1 dark:bg-gray-900"
                    >
                        <header className="mb-3 flex items-center justify-between gap-2 px-1">
                            <h6 className="flex items-center gap-2">
                                {taskStatusLabel[status]}
                                <span className="rounded-full bg-gray-200 px-2 text-xs font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                                    {column.length}
                                </span>
                            </h6>
                            {canManage && (
                                <Button
                                    size="xs"
                                    variant="plain"
                                    icon={<AddIcon />}
                                    aria-label={`Add a task to ${taskStatusLabel[status]}`}
                                    title="Add a task"
                                    onClick={() => onAdd(status)}
                                />
                            )}
                        </header>
                        <div
                            ref={(element) => {
                                columnRefs.current[status] = element
                            }}
                            onDragOver={onDragOver(status)}
                            onDragLeave={(event) => {
                                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null)
                            }}
                            onDrop={onDrop(status)}
                            className={classNames(
                                'flex min-h-24 flex-1 flex-col gap-3 rounded-xl transition',
                                over?.status === status && 'bg-primary-subtle/40',
                            )}
                        >
                            {column.map((task, index) => (
                                <div key={task.id}>
                                    {showLine(index) && (
                                        <div className="mb-3 h-1 rounded-full bg-primary" aria-hidden />
                                    )}
                                    <TaskCard
                                        task={task}
                                        progress={progress.get(task.id)}
                                        draggable={canManage}
                                        dragging={dragging?.task.id === task.id}
                                        onOpen={() => onOpen(task)}
                                        onAddSubtask={() => onAddSubtask(task)}
                                        onMoveTo={(to) => onMove(task, to, columns[to].length, 'menu')}
                                        onDragStart={(event) => {
                                            event.dataTransfer.effectAllowed = 'move'
                                            event.dataTransfer.setData('text/plain', task.code)
                                            setDragging({ task, index })
                                        }}
                                        onDragEnd={() => {
                                            setDragging(null)
                                            setOver(null)
                                        }}
                                    />
                                </div>
                            ))}
                            {showLine(column.length) && <div className="h-1 rounded-full bg-primary" aria-hidden />}
                            {!column.length && !showLine(0) && (
                                <p className="px-1 py-4 text-center text-xs text-gray-400">
                                    {canManage ? 'Drop a card here' : 'Nothing here'}
                                </p>
                            )}
                        </div>
                    </section>
                )
            })}
        </div>
    )
}
