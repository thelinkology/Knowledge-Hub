import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { asUser, createClient, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261210000200_client_tasks: the client task board. Tasks are numbered per client, ordered within
 * their column, moved by move_client_task, and read by editors only.
 */

let db: TestDb
let editor: string
let other: string
let viewer: string
let client: string

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
    other = await createUser(db, 'other@example.com', 'editor')
    viewer = await createUser(db, 'viewer@example.com', 'viewer')
})

beforeEach(async () => {
    client = await createClient(db, `Client ${Math.random().toString(36).slice(2, 8)}`)
})

afterAll(async () => {
    await db.close()
})

const save = async (fields: Record<string, unknown>, taskId: string | null = null, assignees: string[] = []) => {
    const { rows } = await db.query<{ id: string }>(`select public.save_client_task($1, $2, $3, $4, $5) as id`, [
        client,
        taskId,
        JSON.stringify(fields),
        assignees,
        editor,
    ])
    return rows[0].id
}

const move = (taskId: string, status: string, index: number) =>
    db.query(`select public.move_client_task($1, $2, $3, $4, $5)`, [client, taskId, status, index, editor])

/** The board: each column's task titles, top to bottom */
const board = async () => {
    const { rows } = await db.query<{ status: string; title: string; position: number }>(
        `select status, title, position from public.client_tasks where client_id = $1 order by status, position`,
        [client],
    )
    const columns: Record<string, string[]> = {}
    for (const row of rows) (columns[row.status] ??= []).push(row.title)
    // Positions are always 0, 1, 2 … within a column
    for (const status of Object.keys(columns)) {
        expect(rows.filter((r) => r.status === status).map((r) => r.position)).toEqual(columns[status].map((_, i) => i))
    }
    return columns
}

describe('client tasks', () => {
    it('numbers tasks per client and adds each to the bottom of its column', async () => {
        await save({ title: 'First' })
        await save({ title: 'Second' })
        await save({ title: 'Started', status: 'in_progress' })
        const { rows } = await db.query<{ number: number }>(
            `select number from public.client_tasks where client_id = $1 order by number`,
            [client],
        )
        expect(rows.map((r) => r.number)).toEqual([1, 2, 3])
        expect(await board()).toEqual({ todo: ['First', 'Second'], in_progress: ['Started'] })
    })

    it('moves a task within a column and across columns, renumbering both', async () => {
        const a = await save({ title: 'Task A' })
        await save({ title: 'Task B' })
        await save({ title: 'Task C' })
        await save({ title: 'Task X', status: 'in_review' })
        await move(a, 'todo', 2)
        expect(await board()).toEqual({ todo: ['Task B', 'Task C', 'Task A'], in_review: ['Task X'] })
        await move(a, 'in_review', 0)
        expect(await board()).toEqual({ todo: ['Task B', 'Task C'], in_review: ['Task A', 'Task X'] })
        // Past the end lands at the bottom
        const b = (
            await db.query<{ id: string }>(
                `select id from public.client_tasks where title = 'Task B' and client_id = $1`,
                [client],
            )
        ).rows[0].id
        await move(b, 'in_review', 99)
        expect(await board()).toEqual({ todo: ['Task C'], in_review: ['Task A', 'Task X', 'Task B'] })
    })

    it('puts an edited task with a new status at the bottom of that column', async () => {
        const a = await save({ title: 'Task A' })
        await save({ title: 'Done already', status: 'done' })
        await save({ title: 'Task A', status: 'done' }, a)
        expect(await board()).toEqual({ done: ['Done already', 'Task A'] })
    })

    it('sets the assignees to exactly the list given', async () => {
        const task = await save({ title: 'Assigned' }, null, [editor, other])
        await save({ title: 'Assigned' }, task, [other])
        const { rows } = await db.query<{ user_id: string }>(
            `select user_id from public.client_task_assignees where task_id = $1`,
            [task],
        )
        expect(rows.map((r) => r.user_id)).toEqual([other])
    })

    it('refuses a task of another client', async () => {
        const task = await save({ title: 'Mine' })
        const elsewhere = await createClient(db, 'Elsewhere')
        await expect(
            db.query(`select public.move_client_task($1, $2, 'done', 0, $3)`, [elsewhere, task, editor]),
        ).rejects.toThrow(/TASK_NOT_FOUND/)
    })

    it('keeps comments with their task and refuses empty ones', async () => {
        const task = await save({ title: 'Discussed' })
        await db.query(
            `insert into public.client_task_comments (task_id, author_id, body) values ($1, $2, 'Looks good')`,
            [task, editor],
        )
        await expect(
            db.query(`insert into public.client_task_comments (task_id, author_id, body) values ($1, $2, '   ')`, [
                task,
                editor,
            ]),
        ).rejects.toThrow(/client_task_comments_body_check/)
        await db.query(`delete from public.client_tasks where id = $1`, [task])
        const { rows } = await db.query(`select 1 from public.client_task_comments where task_id = $1`, [task])
        expect(rows).toHaveLength(0)
    })

    it('lets editors read tasks, never viewers, and nobody write from the browser', async () => {
        const task = await save({ title: 'Private' }, null, [editor])
        const read = (userId: string, table: string) =>
            asUser(db, userId, async () => (await db.query(`select 1 from public.${table}`)).rows.length)
        expect(await read(editor, 'client_tasks')).toBeGreaterThan(0)
        expect(await read(editor, 'client_task_assignees')).toBeGreaterThan(0)
        expect(await read(viewer, 'client_tasks')).toBe(0)
        expect(await read(viewer, 'client_task_assignees')).toBe(0)
        await db.query(`insert into public.client_task_comments (task_id, author_id, body) values ($1, $2, 'Hi')`, [
            task,
            editor,
        ])
        expect(await read(editor, 'client_task_comments')).toBeGreaterThan(0)
        expect(await read(viewer, 'client_task_comments')).toBe(0)
        await expect(
            asUser(db, editor, () =>
                db.query(`update public.client_tasks set title = 'Changed' where id = $1`, [task]),
            ),
        ).rejects.toThrow(/permission denied/)
        await expect(
            asUser(db, editor, () =>
                db.query(`select public.move_client_task($1, $2, 'done', 0, $3)`, [client, task, editor]),
            ),
        ).rejects.toThrow(/permission denied/)
    })
})

describe('task start dates (20261211000600)', () => {
    const dates = async (id: string) =>
        (
            await db.query<{ starts_on: string | null; due_on: string | null }>(
                `select starts_on::text, due_on::text from public.client_tasks where id = $1`,
                [id],
            )
        ).rows[0]

    it('saves a start date, keeps it when left out and clears it when null', async () => {
        const id = await save({ title: 'Model the data', startsOn: '2026-07-13', dueOn: '2026-07-17' })
        expect(await dates(id)).toEqual({ starts_on: '2026-07-13', due_on: '2026-07-17' })
        await save({ title: 'Model the data (renamed)' }, id)
        expect(await dates(id)).toEqual({ starts_on: '2026-07-13', due_on: '2026-07-17' })
        await save({ startsOn: null }, id)
        expect(await dates(id)).toEqual({ starts_on: null, due_on: '2026-07-17' })
    })

    it('refuses a start after the due date', async () => {
        await expect(save({ title: 'Backwards', startsOn: '2026-08-02', dueOn: '2026-08-01' })).rejects.toThrow(
            /client_tasks_dates_check/,
        )
    })
})
