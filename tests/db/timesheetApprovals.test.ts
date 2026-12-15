import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { asUser, createClient, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migrations 20261215000400_approver_role and 20261215000500_timesheet_approvals: a submitted or approved week is
 * locked for everyone (the timer included), each submission is a new timesheet, and approvers are administrators.
 */

const MONDAY = '2026-12-07'

let db: TestDb
let ann: string
let approver: string
let viewer: string
let client: string
let task: string

beforeAll(async () => {
    db = await createTestDb()
    ann = await createUser(db, 'ann@example.com', 'editor')
    approver = await createUser(db, 'approver@example.com', 'approver')
    viewer = await createUser(db, 'viewer@example.com', 'viewer')
})

beforeEach(async () => {
    await db.exec('delete from public.clients; delete from public.timesheets; delete from public.time_timers')
    client = await createClient(db, 'Contoso')
    const { rows } = await db.query<{ id: string }>(
        `select public.save_client_task($1, null, '{"title": "Phase 1"}', '{}', $2) as id`,
        [client, ann],
    )
    task = rows[0].id
})

afterAll(async () => {
    await db.close()
})

const log = async (day: string, minutes = 60, scoped = true) =>
    (
        await db.query<{ id: string }>(
            `insert into public.time_entries (client_id, task_id, user_id, person_name, spent_on, minutes, scoped)
             values ($1, $2, $3, 'Ann', $4, $5, $6) returning id`,
            [client, task, ann, day, minutes, scoped],
        )
    ).rows[0].id

const submit = async (start = MONDAY) =>
    (await db.query<{ id: string }>(`select public.submit_timesheet($1, 'Ann', $2) as id`, [ann, start])).rows[0].id

const decide = (id: string, status: 'approved' | 'returned') =>
    db.query(`update public.timesheets set status = $2, decided_at = now(), decided_by = $3 where id = $1`, [
        id,
        status,
        approver,
    ])

const list = async (status: string | null, id: string | null = null) =>
    (
        await db.query<{ id: string; scoped_minutes: number; other_minutes: number; total: number }>(
            `select * from public.list_timesheets($1, $2, 0, 10)`,
            [status, id],
        )
    ).rows

const setMinutes = (id: string, minutes: number) =>
    db.query(`update public.time_entries set minutes = $2 where id = $1`, [id, minutes])
const remove = (id: string) => db.query(`delete from public.time_entries where id = $1`, [id])

describe('submitting a week', () => {
    it('takes Monday to Sunday, with its hours, once', async () => {
        await log(MONDAY, 60)
        await log('2026-12-13', 30, false)
        await log('2026-12-14', 600)
        const id = await submit()
        expect(await list('pending')).toEqual([
            expect.objectContaining({ id, scoped_minutes: 60, other_minutes: 30, total: 1 }),
        ])
        await expect(submit()).rejects.toThrow(/TIMESHEET_SUBMITTED/)
    })

    it('needs hours, and a Monday', async () => {
        await expect(submit()).rejects.toThrow(/TIMESHEET_EMPTY/)
        expect(await list(null)).toEqual([])
        await log('2026-12-08')
        await expect(submit('2026-12-08')).rejects.toThrow(/week_start/)
    })
})

describe('a locked week', () => {
    it('keeps its hours while it waits, until it is withdrawn', async () => {
        const entry = await log('2026-12-08')
        const other = await log('2026-12-15')
        const id = await submit()
        await expect(log('2026-12-13')).rejects.toThrow(/TIME_WEEK_PENDING/)
        await expect(setMinutes(entry, 90)).rejects.toThrow(/TIME_WEEK_PENDING/)
        await expect(remove(entry)).rejects.toThrow(/TIME_WEEK_PENDING/)
        // Not moved in or out either
        const move = (which: string, day: string) =>
            db.query(`update public.time_entries set spent_on = $2 where id = $1`, [which, day])
        await expect(move(entry, '2026-12-16')).rejects.toThrow(/TIME_WEEK_PENDING/)
        await expect(move(other, '2026-12-09')).rejects.toThrow(/TIME_WEEK_PENDING/)
        await setMinutes(other, 120)
        await db.query(`delete from public.timesheets where id = $1`, [id])
        await setMinutes(entry, 90)
        await remove(entry)
    })

    it('stays locked once approved, and opens when it is sent back', async () => {
        const entry = await log('2026-12-08')
        const first = await submit()
        await decide(first, 'approved')
        await expect(setMinutes(entry, 90)).rejects.toThrow(/TIME_WEEK_APPROVED/)
        await decide(first, 'returned')
        await setMinutes(entry, 90)
        await log('2026-12-09', 30)
        const second = await submit()
        expect(second).not.toBe(first)
        expect(await list(null)).toEqual([expect.objectContaining({ id: second, scoped_minutes: 120 })])
        expect(await list(null, first)).toEqual([])
    })

    it('refuses the timer’s time and leaves the timer running', async () => {
        await log('2026-12-08')
        await submit()
        await db.query(`insert into public.time_timers (user_id, task_id) values ($1, $2)`, [ann, task])
        await expect(db.query(`select public.stop_time_timer($1, 'Ann', '2026-12-09')`, [ann])).rejects.toThrow(
            /TIME_WEEK_PENDING/,
        )
        expect((await db.query(`select 1 from public.time_timers`)).rows).toHaveLength(1)
    })

    it('goes with its client, and outlives its person', async () => {
        const gone = await createUser(db, `gone-${client}@example.com`, 'editor')
        await db.query(
            `insert into public.time_entries (client_id, task_id, user_id, person_name, spent_on, minutes)
             values ($1, $2, $3, 'Gone', $4, 60)`,
            [client, task, gone, MONDAY],
        )
        const { rows } = await db.query<{ id: string }>(`select public.submit_timesheet($1, 'Gone', $2) as id`, [
            gone,
            MONDAY,
        ])
        await decide(rows[0].id, 'approved')
        await db.query(`delete from auth.users where id = $1`, [gone])
        expect(await list('approved')).toEqual([
            expect.objectContaining({ user_id: null, person_name: 'Gone', scoped_minutes: 60 }),
        ])
        await expect(db.query(`update public.time_entries set minutes = 90`)).rejects.toThrow(/TIME_WEEK_APPROVED/)
        await db.query(`delete from public.clients where id = $1`, [client])
        expect((await db.query(`select 1 from public.time_entries`)).rows).toEqual([])
    })
})

describe('the approver role', () => {
    it('reads what administrators read; nobody writes timesheets from the browser', async () => {
        await log(MONDAY)
        await submit()
        await db.query(`insert into public.audit_events (action, entity_type) values ('test', 'test')`)
        const count = async (table: string) => (await db.query(`select 1 from public.${table}`)).rows.length
        await asUser(db, approver, async () => {
            expect(await count('audit_events')).toBeGreaterThan(0)
            expect(await count('timesheets')).toBe(1)
            await expect(db.query(`update public.timesheets set status = 'approved'`)).rejects.toThrow(/permission/)
            await expect(db.query(`select public.submit_timesheet($1, 'x', $2)`, [ann, MONDAY])).rejects.toThrow(
                /permission/,
            )
        })
        await asUser(db, viewer, async () => expect(await count('timesheets')).toBe(0))
    })
})
