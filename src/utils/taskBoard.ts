import { TASK_STATUSES, type ClientTask, type TaskStatus } from '@/@types/tasks/ClientTask'

/*
 * The client task board: card codes, columns, and the move the server makes (move_client_task), applied in
 * the browser first so a dragged card lands at once.
 */

/** T-001, T-002 … (four digits and more once past 999) */
export const taskCode = (number: number) => `T-${String(number).padStart(3, '0')}`

/** Each column's tasks, top to bottom */
export function taskColumns(tasks: readonly ClientTask[]): Record<TaskStatus, ClientTask[]> {
    const columns = Object.fromEntries(TASK_STATUSES.map((status) => [status, [] as ClientTask[]])) as Record<
        TaskStatus,
        ClientTask[]
    >
    for (const task of tasks) columns[task.status].push(task)
    for (const status of TASK_STATUSES) columns[status].sort((a, b) => a.position - b.position || a.number - b.number)
    return columns
}

/**
 * The board after moving a task to `status` at `index` (0 = top; past the end = bottom): both columns are
 * renumbered 0, 1, 2 …, exactly as the server does it. An unknown task leaves the board as it was.
 */
export function moveTask(
    tasks: readonly ClientTask[],
    taskId: string,
    status: TaskStatus,
    index: number,
): ClientTask[] {
    const moving = tasks.find((task) => task.id === taskId)
    if (!moving) return [...tasks]
    const columns = taskColumns(tasks.filter((task) => task.id !== taskId))
    const target = columns[status]
    target.splice(Math.min(Math.max(index, 0), target.length), 0, { ...moving, status })
    const placed = new Map<string, ClientTask>()
    for (const column of TASK_STATUSES) {
        columns[column].forEach((task, position) => placed.set(task.id, { ...task, position }))
    }
    return tasks.map((task) => placed.get(task.id) ?? task)
}

/** Where a card dropped at `index` of its own column ends up, counting it out first (dragging down a column) */
export const dropIndex = (fromStatus: TaskStatus, fromIndex: number, toStatus: TaskStatus, toIndex: number) =>
    fromStatus === toStatus && toIndex > fromIndex ? toIndex - 1 : toIndex
