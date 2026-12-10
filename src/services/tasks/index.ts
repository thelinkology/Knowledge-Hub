import useSWR, { type SWRConfiguration } from 'swr'
import api from '@/services/api'
import { tryParseDate } from '@/utils/parse'
import type {
    AddTaskCommentInput,
    ClientTask,
    MoveTaskInput,
    SaveTaskInput,
    TaskComment,
} from '@/@types/tasks/ClientTask'

const ensureTask = (t: ClientTask): ClientTask => ({ ...t, updatedAt: tryParseDate(t.updatedAt) as Date })
const ensureComment = (c: TaskComment): TaskComment => ({ ...c, createdAt: tryParseDate(c.createdAt) as Date })

export const getTasksUrl = (clientId: string) => `/clients/${clientId}/tasks`
const taskUrl = (clientId: string, taskId: string) => `${getTasksUrl(clientId)}/${taskId}`
const commentsUrl = (clientId: string, taskId: string) => `${taskUrl(clientId, taskId)}/comments`

/** The client's task board (page-local: the Tasks tab reads it directly) */
export const useSWRClientTasks = (clientId: string, config?: SWRConfiguration<ClientTask[]>) =>
    useSWR(
        getTasksUrl(clientId),
        async () => (await api.fetchJson<ClientTask[]>({ method: 'get', url: getTasksUrl(clientId) })).map(ensureTask),
        config,
    )

export const apiSaveTask = async (clientId: string, taskId: string | null, input: SaveTaskInput) =>
    ensureTask(
        await api.fetchJson<ClientTask>(
            taskId
                ? { method: 'put', url: taskUrl(clientId, taskId), data: input }
                : { method: 'post', url: getTasksUrl(clientId), data: input },
        ),
    )

/** Answers with the whole board as the server now has it */
export const apiMoveTask = async (clientId: string, taskId: string, input: MoveTaskInput) =>
    (await api.fetchJson<ClientTask[]>({ method: 'post', url: `${taskUrl(clientId, taskId)}/move`, data: input })).map(
        ensureTask,
    )

export const apiDeleteTask = (clientId: string, taskId: string) =>
    api.fetchJson<void>({ method: 'delete', url: taskUrl(clientId, taskId) })

/** The task's comments (fetched only while its dialog is open) */
export const useSWRTaskComments = (clientId: string, taskId: string | null) =>
    useSWR(taskId ? commentsUrl(clientId, taskId) : null, async () =>
        (await api.fetchJson<TaskComment[]>({ method: 'get', url: commentsUrl(clientId, taskId!) })).map(ensureComment),
    )

export const apiAddTaskComment = async (clientId: string, taskId: string, input: AddTaskCommentInput) =>
    ensureComment(await api.fetchJson<TaskComment>({ method: 'post', url: commentsUrl(clientId, taskId), data: input }))

export const apiDeleteTaskComment = (clientId: string, taskId: string, commentId: string) =>
    api.fetchJson<void>({ method: 'delete', url: `${commentsUrl(clientId, taskId)}/${commentId}` })
