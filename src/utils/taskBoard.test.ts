import { describe, expect, it } from 'vitest'
import { dropIndex, moveTask, taskCode, taskColumns } from './taskBoard'
import type { ClientTask, TaskStatus } from '@/@types/tasks/ClientTask'

const task = (number: number, status: TaskStatus, position: number): ClientTask => ({
    id: `t${number}`,
    number,
    code: taskCode(number),
    title: `Task ${number}`,
    details: '',
    status,
    kind: 'task',
    priority: 'normal',
    startsOn: null,
    dueOn: null,
    buildId: null,
    buildTag: null,
    position,
    assignees: [],
    commentCount: 0,
    updatedAt: new Date(0),
    updatedByName: null,
})

const titles = (tasks: ClientTask[]) =>
    Object.fromEntries(
        Object.entries(taskColumns(tasks)).map(([status, column]) => [status, column.map((t) => t.number)]),
    )

describe('task board', () => {
    it('codes tasks', () => {
        expect(taskCode(7)).toBe('T-007')
        expect(taskCode(1234)).toBe('T-1234')
    })

    it('orders each column by position', () => {
        expect(titles([task(1, 'todo', 1), task(2, 'todo', 0), task(3, 'done', 0)])).toEqual({
            todo: [2, 1],
            in_progress: [],
            in_review: [],
            done: [3],
        })
    })

    it('moves within a column and across columns, renumbering both like the server', () => {
        const board = [task(1, 'todo', 0), task(2, 'todo', 1), task(3, 'todo', 2), task(4, 'in_review', 0)]
        const down = moveTask(board, 't1', 'todo', 2)
        expect(titles(down).todo).toEqual([2, 3, 1])
        const across = moveTask(down, 't1', 'in_review', 0)
        expect(titles(across)).toMatchObject({ todo: [2, 3], in_review: [1, 4] })
        expect(across.map((t) => t.position)).toEqual([0, 0, 1, 1])
        expect(titles(moveTask(across, 't2', 'in_review', 99)).in_review).toEqual([1, 4, 2])
        expect(moveTask(board, 'nope', 'done', 0)).toEqual(board)
    })

    it('counts a card out of its own column when dropping it lower down', () => {
        expect(dropIndex('todo', 0, 'todo', 3)).toBe(2)
        expect(dropIndex('todo', 2, 'todo', 0)).toBe(0)
        expect(dropIndex('todo', 0, 'done', 3)).toBe(3)
    })
})
