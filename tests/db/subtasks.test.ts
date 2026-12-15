import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createClient, createTestDb, createUser, readMigration, type TestDb } from './testDb'

/*
 * Migrations 20261215000100_subtasks and 20261215000300_subtask_numbers: one level of subtasks under a client's main
 * tasks, numbered under them (T-002.1), kept out of the board's columns (positions, moves), and never re-parented once
 * saved.
 */

let db: TestDb
let editor: string
let client: string

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
})

beforeEach(async () => {
    client = await createClient(db, `Client ${Math.random().toString(36).slice(2, 8)}`)
})

afterAll(async () => {
    await db.close()
})

const save = async (fields: Record<string, unknown>, taskId: string | null = null) =>
    (
        await db.query<{ id: string }>(`select public.save_client_task($1, $2, $3, '{}', $4) as id`, [
            client,
            taskId,
            JSON.stringify(fields),
            editor,
        ])
    ).rows[0].id

const move = (taskId: string, status: string, index: number) =>
    db.query(`select public.move_client_task($1, $2, $3, $4, $5)`, [client, taskId, status, index, editor])

const row = async (id: string) =>
    (
        await db.query<{
            parent_id: string | null
            parent_number: number | null
            number: number
            position: number
            status: string
        }>(`select parent_id, parent_number, number, position, status from public.client_tasks where id = $1`, [id])
    ).rows[0]

describe('subtasks', () => {
    it('are numbered and ordered under their main task, and leave the main tasks’ numbers alone', async () => {
        await save({ title: 'First main' })
        const main = await save({ title: 'Main' })
        const first = await save({ title: 'First step', parentId: main })
        const second = await save({ title: 'Second step', parentId: main, status: 'done' })
        const sub = { parent_id: main, parent_number: 2 }
        expect(await row(first)).toEqual({ ...sub, number: 1, position: 0, status: 'todo' })
        expect(await row(second)).toEqual({ ...sub, number: 2, position: 1, status: 'done' })
        const next = await save({ title: 'Next main' })
        expect(await row(next)).toMatchObject({ parent_id: null, parent_number: null, number: 3 })
        expect((await row(await save({ title: 'Its step', parentId: next }))).number).toBe(1)
    })

    it('stay out of the columns’ positions, for new, edited and moved tasks', async () => {
        const main = await save({ title: 'Main' })
        const sub = await save({ title: 'Step', parentId: main })
        await save({ title: 'Other step', parentId: main })
        const next = await save({ title: 'Next' })
        expect((await row(next)).position).toBe(1)
        // A subtask's status changes without moving it
        await save({ status: 'done' }, sub)
        expect(await row(sub)).toMatchObject({ position: 0, status: 'done' })
        await move(next, 'done', 5)
        expect(await row(next)).toMatchObject({ position: 0, status: 'done' })
        await move(next, 'todo', 0)
        expect((await row(next)).position).toBe(0)
        expect((await row(main)).position).toBe(1)
        expect(await row(sub)).toMatchObject({ parent_id: main, position: 0, status: 'done' })
    })

    it('can’t have subtasks, another client’s parent, or a place on the board', async () => {
        const main = await save({ title: 'Main' })
        const sub = await save({ title: 'Step', parentId: main })
        await expect(save({ title: 'Too deep', parentId: sub })).rejects.toThrow(/SUBTASK_TOO_DEEP/)
        await expect(move(sub, 'done', 0)).rejects.toThrow(/TASK_NOT_FOUND/)
        client = await createClient(db, 'Another client')
        await expect(save({ title: 'Wrong client', parentId: main })).rejects.toThrow(/SUBTASK_PARENT_MISSING/)
    })

    it('keep their parent once saved, and go with it when it’s deleted', async () => {
        const main = await save({ title: 'Main' })
        const other = await save({ title: 'Other' })
        const sub = await save({ title: 'Step', parentId: main })
        await save({ title: 'Other', parentId: main }, other)
        expect((await row(other)).parent_id).toBeNull()
        await save({ title: 'Step', parentId: null }, sub)
        expect((await row(sub)).parent_id).toBe(main)
        await db.query(`delete from public.client_tasks where id = $1`, [main])
        expect(await row(sub)).toBeUndefined()
    })
})

describe('renumbering', () => {
    it('moves existing subtasks under their main task, in the activity log too', async () => {
        const old = await createTestDb((file) => file < '20261215000300')
        try {
            const person = await createUser(old, 'editor@example.com', 'editor')
            const contoso = await createClient(old, 'Contoso')
            const add = async (title: string, parentId: string | null = null) => {
                const { rows } = await old.query<{ id: string }>(
                    `select public.save_client_task($1, null, $2, '{}', $3) as id`,
                    [contoso, JSON.stringify({ title, parentId }), person],
                )
                return rows[0].id
            }
            await add('T1')
            const main = await add('T2')
            const early = await add('S3', main)
            await add('T4')
            await add('S5', main)
            await old.query(
                `insert into public.client_activity (client_id, area, action, subject_id, subject_label)
                 values ($1, 'task', 'created', $2, 'T-003'), ($1, 'task', 'created', $3, 'T-002')`,
                [contoso, early, main],
            )
            await old.exec(readMigration('20261215000300_subtask_numbers.sql'))
            const { rows } = await old.query(
                `select title, number, parent_number from public.client_tasks order by title`,
            )
            expect(rows).toEqual([
                { title: 'S3', number: 1, parent_number: 2 },
                { title: 'S5', number: 2, parent_number: 2 },
                { title: 'T1', number: 1, parent_number: null },
                { title: 'T2', number: 2, parent_number: null },
                { title: 'T4', number: 4, parent_number: null },
            ])
            const labels = await old.query(`select subject_label from public.client_activity order by 1`)
            expect(labels.rows).toEqual([{ subject_label: 'T-002' }, { subject_label: 'T-002.1' }])
        } finally {
            await old.close()
        }
    })
})
