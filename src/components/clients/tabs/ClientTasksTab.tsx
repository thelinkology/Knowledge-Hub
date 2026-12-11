'use client'

import { useState } from 'react'
import dayjs from 'dayjs'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Segment from '@/components/ui/Segment'
import Select from '@/components/ui/Select'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import TaskBoard from '@/components/clients/tasks/TaskBoard'
import TaskDialog from '@/components/clients/tasks/TaskDialog'
import TaskGantt from '@/components/clients/tasks/TaskGantt'
import { AddIcon, BoardIcon, GanttIcon } from '@/configs/icons.config'
import { useSWRClientFiles } from '@/services/clientFiles'
import { apiMoveTask, apiSaveTask, useSWRClientTasks } from '@/services/tasks'
import { getClientState } from '@/stores/AppStores'
import { boardIndex, moveTask, taskAssignees, tasksAssignedTo } from '@/utils/taskBoard'
import { formatDate } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import useUrlChoice from '@/utils/hooks/useUrlChoice'
import { taskStatusLabel, type ClientTask, type TaskStatus } from '@/@types/tasks/ClientTask'

interface ClientTasksTabProps {
    clientId: string
}

type Opened = { task: ClientTask } | { newStatus: TaskStatus }
const TASK_VIEWS = ['board', 'gantt'] as const
type TaskView = (typeof TASK_VIEWS)[number]

/**
 * The client page's "Tasks" tab: the delivery team's work for this client, as a board (drag cards between
 * columns, or move them with a card's "…" menu) or a Gantt chart (drag bars to reschedule). The view and the
 * assignee filter (Everyone / Me / a person, for both views) live in the URL: `?tasks=gantt&who=me`.
 */
export default function ClientTasksTab({ clientId }: ClientTasksTabProps) {
    const { user, can } = useSession()
    const canManage = can('clients.manage')
    const tasks = useSWRClientTasks(clientId)
    const files = useSWRClientFiles(clientId)
    const [opened, setOpened] = useState<Opened | null>(null)
    const [view, setView] = useUrlChoice<TaskView>('tasks', TASK_VIEWS, 'board')
    // '' = everyone, 'me', or a person's id
    const [who, setWho] = useUrlChoice<string>('who', null, '')
    const [today] = useState(() => dayjs().format('YYYY-MM-DD'))

    if (tasks.error && !tasks.data) {
        return (
            <ErrorState
                title="Couldn’t load the task board"
                message={`${tryGetErrorMessage(tasks.error)} Check your connection and try again.`}
                onRetry={() => void tasks.mutate()}
            />
        )
    }
    if (!tasks.data) return <Loading loading message="Loading the task board…" />

    // The tiles above the tabs count open and overdue tasks: recount them after a change
    const recountClient = () => void getClientState(clientId).refresh()

    const people = taskAssignees(tasks.data)
    const me = user?.id ?? null
    const personId = who === 'me' ? me : people.some((p) => p.id === who) ? who : null
    const shown = tasksAssignedTo(tasks.data, personId)
    const whoOptions = [
        { value: '', label: 'Everyone' },
        ...(me ? [{ value: 'me', label: 'Me' }] : []),
        ...people.filter((p) => p.id !== me).map((p) => ({ value: p.id, label: p.name })),
    ]
    const whoKey = !personId ? '' : personId === me ? 'me' : personId
    const whoValue = whoOptions.find((o) => o.value === whoKey) ?? whoOptions[0]

    // The card lands at once; the server's board replaces it (or the old one comes back if the move fails).
    // On a filtered board `index` counts the shown cards only: it is turned into the whole column's first.
    const move = async (task: ClientTask, status: TaskStatus, shownIndex: number, how: 'drag' | 'menu') => {
        const before = tasks.data ?? []
        const index = personId ? boardIndex(before, shown, task.id, status, shownIndex) : shownIndex
        await tasks.mutate(moveTask(before, task.id, status, index), { revalidate: false })
        try {
            await tasks.mutate(await apiMoveTask(clientId, task.id, { status, index }), { revalidate: false })
            // A drag shows where the card landed; a move from the menu sends it out of sight, so say where
            if (how === 'menu') toastSuccess(`${task.code} moved to ${taskStatusLabel[status]}.`)
            recountClient()
        } catch (error) {
            toastError(`${task.code} couldn’t be moved.`, error)
            await tasks.mutate(before, { revalidate: true })
        }
    }

    // The bar lands at once; the server's task replaces it (or it goes back if the save fails)
    const reschedule = async (task: ClientTask, dates: { startsOn: string | null; dueOn: string | null }) => {
        const before = tasks.data ?? []
        await tasks.mutate(
            before.map((t) => (t.id === task.id ? { ...t, ...dates } : t)),
            { revalidate: false },
        )
        try {
            const saved = await apiSaveTask(clientId, task.id, {
                title: task.title,
                details: task.details,
                status: task.status,
                kind: task.kind,
                priority: task.priority,
                buildId: task.buildId,
                assigneeIds: task.assignees.map((a) => a.id),
                ...dates,
            })
            await tasks.mutate((current) => current?.map((t) => (t.id === saved.id ? saved : t)), {
                revalidate: false,
            })
            recountClient()
            toastSuccess(
                `${task.code} now ${
                    dates.startsOn && dates.dueOn && dates.startsOn !== dates.dueOn
                        ? `runs ${formatDate(dates.startsOn)} – ${formatDate(dates.dueOn)}`
                        : `is due ${formatDate(dates.dueOn ?? dates.startsOn)}`
                }.`,
            )
        } catch (error) {
            toastError(`${task.code} couldn’t be rescheduled.`, error)
            await tasks.mutate(before, { revalidate: true })
        }
    }

    return (
        <Card
            header={{
                content: (
                    <div>
                        <span>{view === 'board' ? 'Task board' : 'Timeline'}</span>
                        <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                            {view === 'board'
                                ? 'The team’s work for this client. Drag a card to another column (or use its … menu), or open it to edit, assign and comment.'
                                : 'When each task runs, from its start to its due date. Click a bar for its details.'}
                        </p>
                    </div>
                ),
                extra: (
                    <div className="flex flex-wrap items-center gap-2">
                        {whoOptions.length > 1 && (
                            <div className="w-44">
                                <Select
                                    size="sm"
                                    aria-label="Assigned to"
                                    isSearchable={whoOptions.length > 8}
                                    options={whoOptions}
                                    value={whoValue}
                                    onChange={(option) => setWho(option?.value ?? '')}
                                />
                            </div>
                        )}
                        <Segment
                            size="sm"
                            value={view}
                            onChange={(value) => typeof value === 'string' && value && setView(value as TaskView)}
                            aria-label="View"
                        >
                            <Segment.Item value="board" type="button">
                                <span className="flex items-center gap-1.5">
                                    <BoardIcon aria-hidden /> Board
                                </span>
                            </Segment.Item>
                            <Segment.Item value="gantt" type="button">
                                <span className="flex items-center gap-1.5">
                                    <GanttIcon aria-hidden /> Gantt
                                </span>
                            </Segment.Item>
                        </Segment>
                        {canManage && (
                            <Button
                                size="sm"
                                variant="solid"
                                icon={<AddIcon />}
                                onClick={() => setOpened({ newStatus: 'todo' })}
                            >
                                New task
                            </Button>
                        )}
                    </div>
                ),
            }}
        >
            {view === 'board' ? (
                <TaskBoard
                    tasks={shown}
                    canManage={canManage}
                    onOpen={(task) => setOpened({ task })}
                    onAdd={(newStatus) => setOpened({ newStatus })}
                    onMove={(task, status, index, how) => void move(task, status, index, how)}
                />
            ) : (
                <TaskGantt
                    tasks={shown}
                    today={today}
                    canManage={canManage}
                    onOpen={(task) => setOpened({ task })}
                    onReschedule={reschedule}
                />
            )}
            {opened && (
                <TaskDialog
                    // A different card is a fresh form
                    key={'task' in opened ? opened.task.id : `new-${opened.newStatus}`}
                    clientId={clientId}
                    builds={files.data?.builds ?? []}
                    task={'task' in opened ? opened.task : null}
                    newStatus={'newStatus' in opened ? opened.newStatus : undefined}
                    canManage={canManage}
                    onClose={() => setOpened(null)}
                    onChanged={() => {
                        void tasks.mutate()
                        recountClient()
                    }}
                />
            )}
        </Card>
    )
}
