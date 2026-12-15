import { describe, expect, it } from 'vitest'
import {
    boardIndex,
    dropIndex,
    moveTask,
    subtaskProgress,
    subtasksOf,
    taskAssignees,
    taskCode,
    taskColumns,
    tasksAssignedTo,
} from './taskBoard'
import type { ClientTask, TaskStatus } from '@/@types/tasks/ClientTask'

const task = (number: number, status: TaskStatus, position: number): ClientTask => ({
    id: `t${number}`,
    number,
    code: taskCode(number),
    parentId: null,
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
        expect(taskCode(1, 2)).toBe('T-002.1')
        expect(taskCode(12, 1234)).toBe('T-1234.12')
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

    it('lists the assignees by name and filters by one', () => {
        const ann = { id: 'a', name: 'Ann' }
        const bob = { id: 'b', name: 'Bob' }
        const board = [
            { ...task(1, 'todo', 0), assignees: [bob] },
            { ...task(2, 'todo', 1), assignees: [ann, bob] },
            task(3, 'done', 0),
        ]
        expect(taskAssignees(board)).toEqual([ann, bob])
        expect(tasksAssignedTo(board, 'a').map((t) => t.number)).toEqual([2])
        expect(tasksAssignedTo(board, 'b').map((t) => t.number)).toEqual([1, 2])
        expect(tasksAssignedTo(board, null)).toHaveLength(3)
    })

    it('turns a move on a filtered board into the whole board’s index', () => {
        // To do: 1, 2, 3, 4; only 2 and 4 are shown
        const board = [
            task(1, 'todo', 0),
            task(2, 'todo', 1),
            task(3, 'todo', 2),
            task(4, 'todo', 3),
            task(5, 'done', 0),
        ]
        const shown = [board[1], board[3], board[4]]
        // Before shown card 4 → before 4 on the whole board
        expect(boardIndex(board, shown, 't5', 'todo', 1)).toBe(3)
        // At the end of the shown cards → just after 4 (the bottom)
        expect(boardIndex(board, shown, 't5', 'todo', 2)).toBe(4)
        // At the top → before 2 (1 stays above it)
        expect(boardIndex(board, shown, 't5', 'todo', 0)).toBe(1)
        // Within its own column, counted without the moving card: 2 dropped after 4
        expect(boardIndex(board, shown, 't2', 'todo', 1)).toBe(3)
        // An empty shown column → the bottom
        expect(boardIndex(board, shown, 't2', 'in_review', 0)).toBe(0)
        expect(boardIndex(board, [board[1]], 't2', 'done', 0)).toBe(1)
    })
})

describe('subtasks', () => {
    const sub = (number: number, parent: number, status: TaskStatus, position: number): ClientTask => ({
        ...task(number, status, position),
        parentId: `t${parent}`,
    })
    const ann = { id: 'a', name: 'Ann' }
    const board = [task(1, 'todo', 0), task(2, 'todo', 1), sub(3, 1, 'done', 1), sub(4, 1, 'todo', 0)]
    const numbers = (tasks: ClientTask[]) => tasks.map((t) => t.number)

    it('stay out of the columns and of a move', () => {
        expect(titles(board)).toMatchObject({ todo: [1, 2], done: [] })
        const moved = moveTask(board, 't1', 'done', 0)
        expect(titles(moved)).toMatchObject({ todo: [2], done: [1] })
        expect(moved.filter((t) => t.parentId)).toEqual(board.filter((t) => t.parentId))
    })

    it('are listed in order and counted per main task', () => {
        expect(numbers(subtasksOf(board, 't1'))).toEqual([4, 3])
        expect(subtasksOf(board, 't2')).toEqual([])
        expect([...subtaskProgress(board)]).toEqual([['t1', { done: 1, total: 2 }]])
    })

    it('keep their main task when only they are someone’s, and all come with a main task that is', () => {
        const onSubtask = board.map((t) => (t.number === 4 ? { ...t, assignees: [ann] } : t))
        expect(numbers(tasksAssignedTo(onSubtask, 'a'))).toEqual([1, 4])
        const onMain = board.map((t) => (t.number === 1 ? { ...t, assignees: [ann] } : t))
        expect(numbers(tasksAssignedTo(onMain, 'a'))).toEqual([1, 3, 4])
    })
})
