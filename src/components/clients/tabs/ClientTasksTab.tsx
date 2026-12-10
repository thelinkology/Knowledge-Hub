'use client'

import { useState } from 'react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { toastError } from '@/components/ui/toast/toast'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import TaskBoard from '@/components/clients/tasks/TaskBoard'
import TaskDialog from '@/components/clients/tasks/TaskDialog'
import { AddIcon } from '@/configs/icons.config'
import { useSWRClientFiles } from '@/services/clientFiles'
import { apiMoveTask, useSWRClientTasks } from '@/services/tasks'
import { moveTask } from '@/utils/taskBoard'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import type { ClientTask, TaskStatus } from '@/@types/tasks/ClientTask'

interface ClientTasksTabProps {
    clientId: string
}

type Opened = { task: ClientTask } | { newStatus: TaskStatus }

/** The client page's "Tasks" tab: the delivery team's board for this client (drag cards between columns) */
export default function ClientTasksTab({ clientId }: ClientTasksTabProps) {
    const { can } = useSession()
    const canManage = can('clients.manage')
    const tasks = useSWRClientTasks(clientId)
    const files = useSWRClientFiles(clientId)
    const [opened, setOpened] = useState<Opened | null>(null)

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

    return (
        <Card
            header={{
                content: (
                    <div>
                        <span>Task board</span>
                        <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                            The team’s work for this client. Drag a card to another column, or open it to edit, assign
                            and comment.
                        </p>
                    </div>
                ),
                extra: canManage && (
                    <Button
                        size="sm"
                        variant="solid"
                        icon={<AddIcon />}
                        onClick={() => setOpened({ newStatus: 'todo' })}
                    >
                        New task
                    </Button>
                ),
            }}
        >
            <TaskBoard
                tasks={tasks.data}
                canManage={canManage}
                onOpen={(task) => setOpened({ task })}
                onAdd={(newStatus) => setOpened({ newStatus })}
                onMove={(task, status, index) => void move(task, status, index)}
            />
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
