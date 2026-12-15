import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { asUser, createClient, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261215000200_time_tracking: hours on main tasks only, at most 24 a day, kept when a person goes and
 * blocking their task's deletion; the timer; bucket and report totals; who reads what.
 */

let db: TestDb
let ann: string
let bob: string
let viewer: string
let client: string
let task: string

beforeAll(async () => {
    db = await createTestDb()
    ann = await createUser(db, 'ann@example.com', 'editor')
    bob = await createUser(db, 'bob@example.com', 'editor')
    viewer = await createUser(db, 'viewer@example.com', 'viewer')
})

beforeEach(async () => {
    await db.exec('delete from public.clients')
    client = await createClient(db, 'Contoso')
    task = await addTask('Phase 1')
})

afterAll(async () => {
    await db.close()
})

const addTask = async (title: string, parentId: string | null = null, clientId = client) =>
    (
        await db.query<{ id: string }>(`select public.save_client_task($1, null, $2, '{}', $3) as id`, [
            clientId,
            JSON.stringify({ title, parentId }),
            ann,
        ])
    ).rows[0].id

interface Logged {
    client?: string
    task?: string
    user?: string
    day?: string
    minutes?: number
    scoped?: boolean
}

const log = async (entry: Logged = {}) =>
    (
        await db.query<{ id: string }>(
            `insert into public.time_entries (client_id, task_id, user_id, person_name, spent_on, minutes, scoped)
             values ($1, $2, $3, 'Name when logged', $4, $5, $6) returning id`,
            [
                entry.client ?? client,
                entry.task ?? task,
                entry.user ?? ann,
                entry.day ?? '2026-12-14',
                entry.minutes ?? 60,
                entry.scoped ?? true,
            ],
        )
    ).rows[0].id

const count = async (table: string) =>
    (await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0].n

describe('time entries', () => {
    it('go on main tasks of the same client only', async () => {
        const sub = await addTask('Step', task)
        await expect(log({ task: sub })).rejects.toThrow(/TIME_ON_SUBTASK/)
        const elsewhere = await createClient(db, 'Elsewhere')
        await expect(log({ client: elsewhere })).rejects.toThrow(/time_entries_task_fkey/)
        await log()
        await expect(db.query(`update public.time_entries set task_id = $1`, [sub])).rejects.toThrow(/TIME_ON_SUBTASK/)
    })

    it('hold 24 hours per person and day at most, also when changed', async () => {
        const id = await log({ minutes: 1000 })
        await expect(log({ minutes: 441 })).rejects.toThrow(/TIME_DAY_FULL/)
        await log({ minutes: 440 })
        await log({ minutes: 1440, user: bob })
        await log({ minutes: 1440, day: '2026-12-15' })
        const change = (minutes: number) =>
            db.query(`update public.time_entries set minutes = $2 where id = $1`, [id, minutes])
        await expect(change(1001)).rejects.toThrow(/TIME_DAY_FULL/)
        await change(900)
    })

    it('keep their task, go with the client, and outlive the person', async () => {
        const leaver = await createUser(db, 'leaver@example.com', 'editor')
        await log({ user: leaver })
        await expect(db.query(`delete from public.client_tasks where id = $1`, [task])).rejects.toThrow(
            /time_entries_task_fkey/,
        )
        await db.query(`delete from public.profiles where id = $1`, [leaver])
        const { rows } = await db.query(`select user_id, person_name from public.time_entries`)
        expect(rows).toEqual([{ user_id: null, person_name: 'Name when logged' }])
        await db.query(`delete from public.clients where id = $1`, [client])
        expect([await count('time_entries'), await count('client_tasks')]).toEqual([0, 0])
    })
})

describe('the timer', () => {
    const start = (minutesAgo: number, taskId = task) =>
        db.query(
            `insert into public.time_timers (user_id, task_id, note, scoped, started_at)
             values ($1, $2, 'Mapping', false, now() - make_interval(mins => $3))`,
            [ann, taskId, minutesAgo],
        )
    const stop = async () =>
        (await db.query<{ id: string }>(`select public.stop_time_timer($1, 'Ann', '2026-12-14') as id`, [ann])).rows[0]
            .id

    it('becomes an entry when stopped, rounded to the minute and never empty', async () => {
        await start(95)
        const { rows } = await db.query(
            `select client_id, task_id, user_id, spent_on::text, minutes, note, scoped
             from public.time_entries where id = $1`,
            [await stop()],
        )
        expect(rows[0]).toEqual({
            client_id: client,
            task_id: task,
            user_id: ann,
            spent_on: '2026-12-14',
            minutes: 95,
            note: 'Mapping',
            scoped: false,
        })
        expect(await count('time_timers')).toBe(0)
        await start(0)
        await stop()
        expect((await db.query(`select 1 from public.time_entries where minutes = 1`)).rows).toHaveLength(1)
    })

    it('is one per person, on main tasks, and stops only when running', async () => {
        await expect(stop()).rejects.toThrow(/TIMER_NOT_RUNNING/)
        await expect(start(1, await addTask('Step', task))).rejects.toThrow(/TIME_ON_SUBTASK/)
        await start(1)
        await expect(start(1)).rejects.toThrow(/time_timers_pkey/)
    })

    it('keeps running when its time can’t be logged', async () => {
        await start(1441)
        await expect(stop()).rejects.toThrow(/TIMER_TOO_LONG/)
        expect(await count('time_timers')).toBe(1)
        await db.exec(`update public.time_timers set started_at = now() - interval '2 hours'`)
        await log({ minutes: 1400 })
        await expect(stop()).rejects.toThrow(/TIME_DAY_FULL/)
        expect(await count('time_timers')).toBe(1)
    })
})

describe('totals', () => {
    const addBucket = (minutes: number) =>
        db.query(`insert into public.client_hour_buckets (client_id, name, minutes) values ($1, 'Hours', $2)`, [
            client,
            minutes,
        ])
    const hours = async (id: string | null) =>
        (await db.query<Record<string, unknown>>(`select * from public.client_hours($1)`, [id])).rows.map((r) => [
            r.client_name,
            Number(r.bucket_minutes),
            Number(r.scoped_minutes),
            Number(r.other_minutes),
        ])

    it('sum a client’s buckets and hours without multiplying them', async () => {
        await addBucket(6000)
        await addBucket(1200)
        await log({ minutes: 120 })
        await log({ minutes: 60, user: bob })
        await log({ minutes: 30, scoped: false })
        const idle = await createClient(db, 'Idle')
        expect(await hours(null)).toEqual([['Contoso', 7200, 180, 30]])
        expect(await hours(idle)).toEqual([['Idle', 0, 0, 0]])
    })

    it('report a period by day, client, task and person', async () => {
        const other = await createClient(db, 'Adco')
        const otherTask = await addTask('Support', null, other)
        await log({ minutes: 120 })
        await log({ minutes: 60, day: '2026-12-15', scoped: false })
        await log({ minutes: 240, client: other, task: otherTask, user: bob })
        await log({ minutes: 600, day: '2026-11-30' })
        const report = async (...args: (string | null)[]) =>
            (await db.query<{ r: Record<string, unknown> }>(`select public.time_report($1, $2, $3, $4) as r`, args))
                .rows[0].r
        expect(await report('2026-12-01', '2026-12-31', null, null)).toMatchObject({
            scopedMinutes: 360,
            otherMinutes: 60,
            entries: 3,
            byDay: [
                { day: '2026-12-14', scoped: 360, other: 0 },
                { day: '2026-12-15', scoped: 0, other: 60 },
            ],
            byClient: [
                { name: 'Adco', scoped: 240, other: 0 },
                { name: 'Contoso', scoped: 120, other: 60 },
            ],
            byTask: [
                { title: 'Support', clientName: 'Adco', number: 1 },
                { title: 'Phase 1', clientName: 'Contoso', scoped: 120, other: 60 },
            ],
            byPerson: [
                { id: bob, scoped: 240, other: 0 },
                { id: ann, scoped: 120, other: 60 },
            ],
        })
        expect(await report(null, null, client, ann)).toMatchObject({ scopedMinutes: 720, entries: 3 })
        expect(await report('2027-01-01', null, null, null)).toEqual({
            scopedMinutes: 0,
            otherMinutes: 0,
            entries: 0,
            byDay: [],
            byClient: [],
            byTask: [],
            byPerson: [],
        })
    })
})

describe('who reads time', () => {
    it('editors entries and buckets, people their own timer, viewers nothing; nobody writes', async () => {
        await log()
        await db.query(`insert into public.client_members (client_id, user_id) values ($1, $2)`, [client, viewer])
        await db.query(`insert into public.client_hour_buckets (client_id, name, minutes) values ($1, 'Hours', 60)`, [
            client,
        ])
        await db.query(`insert into public.time_timers (user_id, task_id) values ($1, $2)`, [ann, task])
        const read = (userId: string, table: string) =>
            asUser(db, userId, async () => (await db.query(`select 1 from public.${table}`)).rows.length)
        expect([await read(bob, 'time_entries'), await read(bob, 'client_hour_buckets')]).toEqual([1, 1])
        expect([await read(ann, 'time_timers'), await read(bob, 'time_timers')]).toEqual([1, 0])
        expect([await read(viewer, 'time_entries'), await read(viewer, 'client_hour_buckets')]).toEqual([0, 0])
        for (const sql of [
            `update public.time_entries set minutes = 5`,
            `delete from public.time_timers`,
            `delete from public.client_hour_buckets`,
            `select public.time_report(null, null, null, null)`,
            `select * from public.client_hours()`,
        ]) {
            await expect(asUser(db, ann, () => db.query(sql))).rejects.toThrow(/permission denied/)
        }
    })
})
