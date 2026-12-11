'use client'

import { useState } from 'react'
import dayjs from 'dayjs'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Segment from '@/components/ui/Segment'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import TaskBoard from '@/components/clients/tasks/TaskBoard'
import TaskDialog from '@/components/clients/tasks/TaskDialog'
import TaskGantt from '@/components/clients/tasks/TaskGantt'
import { AddIcon, BoardIcon, GanttIcon } from '@/configs/icons.config'
import { useSWRClientFiles } from '@/services/clientFiles'
import { apiMoveTask, apiSaveTask, useSWRClientTasks } from '@/services/tasks'
import { moveTask } from '@/utils/taskBoard'
import { formatDate } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import type { ClientTask, TaskStatus } from '@/@types/tasks/ClientTask'

interface ClientTasksTabProps {
    clientId: string
}

type Opened = { task: ClientTask } | { newStatus: TaskStatus }
type TaskView = 'board' | 'gantt'

/**
 * The client page's "Tasks" tab: the delivery team's work for this client, as a board (drag cards between
 * columns) or a Gantt chart (drag bars to reschedule)
 */
export default function ClientTasksTab({ clientId }: ClientTasksTabProps) {
    const { can } = useSession()
    const canManage = can('clients.manage')
    const tasks = useSWRClientTasks(clientId)
    const files = useSWRClientFiles(clientId)
    const [opened, setOpened] = useState<Opened | null>(null)
    const [view, setView] = useState<TaskView>('board')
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

    // The card lands at once; the server's board replaces it (or the old one comes back if the move fails)
    const move = async (task: ClientTask, status: TaskStatus, index: number) => {
        const before = tasks.data ?? []
        await tasks.mutate(moveTask(before, task.id, status, index), { revalidate: false })
        try {
            await tasks.mutate(await apiMoveTask(clientId, task.id, { status, index }), { revalidate: false })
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
                                ? 'The team’s work for this client. Drag a card to another column, or open it to edit, assign and comment.'
                                : 'When each task runs, from its start to its due date. Click a bar for its details.'}
                        </p>
                    </div>
                ),
                extra: (
                    <div className="flex flex-wrap items-center gap-2">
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
                    tasks={tasks.data}
                    canManage={canManage}
                    onOpen={(task) => setOpened({ task })}
                    onAdd={(newStatus) => setOpened({ newStatus })}
                    onMove={(task, status, index) => void move(task, status, index)}
                />
            ) : (
                <TaskGantt
                    tasks={tasks.data}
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
                    onChanged={() => void tasks.mutate()}
                />
            )}
        </Card>
    )
}
