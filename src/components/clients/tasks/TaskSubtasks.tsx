'use client'

import { useId, useRef, useState, type KeyboardEvent } from 'react'
import Button from '@/components/ui/Button'
import Checkbox from '@/components/ui/Checkbox'
import Input from '@/components/ui/Input'
import { toastError } from '@/components/ui/toast/toast'
import AvatarStack from '@/components/shared/AvatarStack'
import { AddIcon } from '@/configs/icons.config'
import { apiSaveTask } from '@/services/tasks'
import { taskInput } from '@/utils/taskBoard'
import { formatDate } from '@/utils/dates'
import classNames from '@/utils/classNames'
import { workStageBarClass } from '@/@types/workload/Workload'
import { SaveTaskSchema, taskStatusLabel, type ClientTask } from '@/@types/tasks/ClientTask'

interface TaskSubtasksProps {
    clientId: string
    task: ClientTask
    subtasks: ClientTask[]
    canManage: boolean
    onOpen: (subtask: ClientTask) => void
    /** After a subtask is added or ticked: reload the board */
    onChanged: () => void
}

const EMPTY = { title: '', startsOn: '', dueOn: '' }

/** "14 – 18 Dec 2026", "Due 18 Dec 2026" or "From 14 Dec 2026" */
function subtaskDates({ startsOn, dueOn }: ClientTask) {
    if (startsOn && dueOn) return `${formatDate(startsOn).replace(/ \d{4}$/, '')} – ${formatDate(dueOn)}`
    if (dueOn) return `Due ${formatDate(dueOn)}`
    return startsOn ? `From ${formatDate(startsOn)}` : 'No dates'
}

/**
 * A main task's subtasks in its dialog: tick one off, open it for the rest (assignees, status, description), or add
 * the next with its dates, which puts it on the Gantt chart under this task.
 */
export default function TaskSubtasks({ clientId, task, subtasks, canManage, onOpen, onChanged }: TaskSubtasksProps) {
    const id = useId()
    const titleRef = useRef<HTMLInputElement | null>(null)
    const [draft, setDraft] = useState(EMPTY)
    const [problem, setProblem] = useState<string | null>(null)
    const [adding, setAdding] = useState(false)
    const [ticking, setTicking] = useState<string | null>(null)
    const done = subtasks.filter((s) => s.status === 'done').length

    const add = async () => {
        const parsed = SaveTaskSchema.safeParse({
            title: draft.title,
            status: 'todo',
            kind: 'task',
            priority: 'normal',
            startsOn: draft.startsOn || null,
            dueOn: draft.dueOn || null,
            buildId: task.buildId,
            parentId: task.id,
        })
        if (!parsed.success) {
            setProblem(parsed.error.issues[0].message)
            return
        }
        setProblem(null)
        setAdding(true)
        try {
            await apiSaveTask(clientId, null, parsed.data)
            setDraft(EMPTY)
            onChanged()
            titleRef.current?.focus()
        } catch (error) {
            toastError('The subtask couldn’t be added.', error)
        } finally {
            setAdding(false)
        }
    }

    const tick = async (subtask: ClientTask) => {
        const status = subtask.status === 'done' ? 'todo' : 'done'
        setTicking(subtask.id)
        try {
            await apiSaveTask(clientId, subtask.id, taskInput(subtask, { status }))
            onChanged()
        } catch (error) {
            toastError(`${subtask.code} couldn’t be changed.`, error)
        } finally {
            setTicking(null)
        }
    }

    const addOnEnter = (event: KeyboardEvent) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        if (!adding) void add()
    }

    return (
        <section aria-labelledby={`${id}-heading`} className="mt-6">
            <h5 id={`${id}-heading`} className="mb-2 flex items-center gap-2">
                Subtasks
                {subtasks.length > 0 && (
                    <span className="rounded-full bg-gray-100 px-2 text-xs font-semibold text-gray-600 tabular-nums dark:bg-gray-700 dark:text-gray-300">
                        {done}/{subtasks.length} done
                    </span>
                )}
            </h5>
            <div className="rounded-2xl border border-gray-200 dark:border-gray-700">
                {subtasks.length > 0 && (
                    <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                        {subtasks.map((subtask) => (
                            <li key={subtask.id} className="flex items-center gap-3 px-4 py-2">
                                <Checkbox
                                    checked={subtask.status === 'done'}
                                    disabled={!canManage || ticking === subtask.id}
                                    onChange={() => void tick(subtask)}
                                    aria-label={`${subtask.code} ${subtask.title}: done`}
                                />
                                <button
                                    type="button"
                                    onClick={() => onOpen(subtask)}
                                    className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg py-1 text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                                >
                                    <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                                        {subtask.code}
                                    </span>
                                    <span
                                        className={classNames(
                                            'min-w-0 flex-1 truncate font-medium',
                                            subtask.status === 'done' &&
                                                'text-gray-500 line-through dark:text-gray-400',
                                        )}
                                        title={subtask.title}
                                    >
                                        {subtask.title}
                                    </span>
                                    {(subtask.status === 'in_progress' || subtask.status === 'in_review') && (
                                        <span className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
                                            <span
                                                aria-hidden
                                                className={classNames(
                                                    'h-2 w-2 rounded-full',
                                                    workStageBarClass[subtask.status],
                                                )}
                                            />
                                            {taskStatusLabel[subtask.status]}
                                        </span>
                                    )}
                                    <span className="text-xs text-gray-500 tabular-nums dark:text-gray-400">
                                        {subtaskDates(subtask)}
                                    </span>
                                </button>
                                {subtask.assignees.length > 0 && (
                                    <AvatarStack people={subtask.assignees} max={3} size={22} />
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                {canManage ? (
                    <div
                        className={classNames(
                            'p-3',
                            subtasks.length > 0 && 'border-t border-gray-100 dark:border-gray-700',
                        )}
                    >
                        <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
                            <Input
                                ref={titleRef}
                                size="sm"
                                aria-label="New subtask"
                                placeholder="Add a subtask…"
                                maxLength={200}
                                value={draft.title}
                                invalid={!!problem}
                                aria-describedby={problem ? `${id}-problem` : undefined}
                                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                                onKeyDown={addOnEnter}
                            />
                            {(['startsOn', 'dueOn'] as const).map((name) => (
                                <Input
                                    key={name}
                                    size="sm"
                                    type="date"
                                    aria-label={name === 'startsOn' ? 'Subtask start date' : 'Subtask due date'}
                                    prefix={
                                        <span className="text-xs text-gray-500">
                                            {name === 'startsOn' ? 'Start' : 'Due'}
                                        </span>
                                    }
                                    value={draft[name]}
                                    onChange={(e) => setDraft({ ...draft, [name]: e.target.value })}
                                    onKeyDown={addOnEnter}
                                />
                            ))}
                            <Button
                                size="sm"
                                icon={<AddIcon />}
                                loading={adding}
                                disabled={!draft.title.trim()}
                                onClick={() => void add()}
                            >
                                Add
                            </Button>
                        </div>
                        {problem && (
                            <p id={`${id}-problem`} role="alert" className="mt-1.5 text-xs text-error">
                                {problem}
                            </p>
                        )}
                    </div>
                ) : (
                    subtasks.length === 0 && (
                        <p className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">No subtasks.</p>
                    )
                )}
            </div>
        </section>
    )
}
