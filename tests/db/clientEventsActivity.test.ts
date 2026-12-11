import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { asUser, createClient, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migrations 20261211000200_client_events (the client calendar) and 20261211000300_client_activity (the
 * client activity log): what an event may be, who reads events, and that a viewer reads only the activity
 * shared with their own clients. 20261211000700_record_client_activity: a save's entries in one call, in order.
 */

let db: TestDb
let editor: string
let viewer: string
let client: string
let otherClient: string

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
    viewer = await createUser(db, 'viewer@example.com', 'viewer')
})

beforeEach(async () => {
    client = await createClient(db, `Client ${Math.random().toString(36).slice(2, 8)}`)
    otherClient = await createClient(db, `Other ${Math.random().toString(36).slice(2, 8)}`)
    await db.query(`insert into public.client_members (client_id, user_id) values ($1, $2)`, [client, viewer])
})

afterAll(async () => {
    await db.close()
})

const addEvent = (fields: Record<string, unknown>) => {
    const event = {
        title: 'Workshop',
        starts_on: '2026-12-07',
        ends_on: '2026-12-07',
        start_time: null,
        end_time: null,
        repeat: 'none',
        repeat_until: null,
        ...fields,
    }
    return db.query(
        `insert into public.client_events (client_id, title, starts_on, ends_on, start_time, end_time, repeat, repeat_until)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
            client,
            event.title,
            event.starts_on,
            event.ends_on,
            event.start_time,
            event.end_time,
            event.repeat,
            event.repeat_until,
        ],
    )
}

describe('client events', () => {
    it('accepts all-day, multi-day, timed and repeating events', async () => {
        await addEvent({})
        await addEvent({ ends_on: '2026-12-09' })
        await addEvent({ start_time: '10:00', end_time: '11:30' })
        await addEvent({ start_time: '11:00', end_time: '12:00', repeat: 'weekly', repeat_until: '2027-03-31' })
    })

    it('refuses impossible dates, times and repeats', async () => {
        await expect(addEvent({ ends_on: '2026-12-06' })).rejects.toThrow()
        await expect(addEvent({ start_time: '10:00' })).rejects.toThrow()
        await expect(addEvent({ start_time: '10:00', end_time: '09:00' })).rejects.toThrow()
        // Timed events stay on one day
        await expect(addEvent({ ends_on: '2026-12-08', start_time: '10:00', end_time: '11:00' })).rejects.toThrow()
        await expect(addEvent({ repeat: 'weekly' })).rejects.toThrow()
        await expect(addEvent({ repeat_until: '2027-01-01' })).rejects.toThrow()
        await expect(addEvent({ repeat: 'weekly', repeat_until: '2030-01-01' })).rejects.toThrow()
        // A weekly occurrence must end before the next one starts
        await expect(
            addEvent({ ends_on: '2026-12-15', repeat: 'weekly', repeat_until: '2027-01-31' }),
        ).rejects.toThrow()
    })

    it('is read by editors only', async () => {
        await addEvent({})
        const viewers = await asUser(
            db,
            viewer,
            async () => (await db.query(`select id from public.client_events`)).rows,
        )
        expect(viewers).toEqual([])
        const editors = await asUser(
            db,
            editor,
            async () => (await db.query(`select id from public.client_events where client_id = $1`, [client])).rows,
        )
        expect(editors).toHaveLength(1)
    })
})

describe('client activity', () => {
    const record = (clientId: string, area: string, action: string, shared: boolean, mentions: string[] = []) =>
        db.query(
            `insert into public.client_activity (client_id, actor_id, area, action, subject_label, shared_with_client, mentions)
             values ($1, $2, $3, $4, 'X-001', $5, $6)`,
            [clientId, editor, area, action, shared, mentions],
        )

    it('refuses actions that are not snake-case words', async () => {
        await expect(record(client, 'task', 'Created!', false)).rejects.toThrow()
    })

    it('shows a viewer only what is shared with their own clients', async () => {
        await record(client, 'task', 'created', false)
        await record(client, 'issue', 'commented', true, [viewer])
        await record(otherClient, 'issue', 'reported', true)

        const seen = await asUser(
            db,
            viewer,
            async () =>
                (
                    await db.query<{ client_id: string; action: string }>(
                        `select client_id, action from public.client_activity where client_id in ($1, $2)`,
                        [client, otherClient],
                    )
                ).rows,
        )
        expect(seen).toEqual([{ client_id: client, action: 'commented' }])

        const editors = await asUser(
            db,
            editor,
            async () =>
                (
                    await db.query(`select id from public.client_activity where client_id in ($1, $2)`, [
                        client,
                        otherClient,
                    ])
                ).rows,
        )
        expect(editors).toHaveLength(3)

        const mentioned = await asUser(
            db,
            editor,
            async () =>
                (
                    await db.query(
                        `select id from public.client_activity where client_id = $1 and mentions @> array[$2]::uuid[]`,
                        [client, viewer],
                    )
                ).rows,
        )
        expect(mentioned).toHaveLength(1)
    })

    it('never lets the browser write', async () => {
        await asUser(db, editor, async () => {
            await expect(record(client, 'task', 'created', false)).rejects.toThrow()
        })
    })
})

describe('record_client_activity', () => {
    const recordMany = (entries: Record<string, unknown>[], actor: string | null = editor) =>
        db.query(`select public.record_client_activity($1, $2)`, [actor, JSON.stringify(entries)])

    const rowsOf = async (clientId: string) =>
        (
            await db.query<{
                action: string
                actor_id: string | null
                subject_id: string | null
                subject_label: string
                details: Record<string, unknown>
                mentions: string[]
                shared_with_client: boolean
            }>(
                `select action, actor_id, subject_id, subject_label, details, mentions, shared_with_client
                 from public.client_activity where client_id = $1 order by created_at desc`,
                [clientId],
            )
        ).rows

    it('writes every entry, newest last in the order given', async () => {
        const issue = '00000000-0000-4000-8000-000000000001'
        const base = { client_id: client, area: 'issue', subject_id: issue, subject_label: 'ISS-001' }
        await recordMany([
            { ...base, action: 'status_changed', details: { from: 'open', to: 'resolved' }, shared_with_client: true },
            { ...base, action: 'labels_added', details: { labels: ['bug'] }, shared_with_client: true },
            { ...base, action: 'assigned', details: { names: ['Ann'] }, mentions: [viewer], shared_with_client: true },
            { ...base, action: 'changed', details: { title: 'T' } },
        ])
        const rows = await rowsOf(client)
        expect(rows.map((r) => r.action)).toEqual(['changed', 'assigned', 'labels_added', 'status_changed'])
        expect(rows.every((r) => r.actor_id === editor && r.subject_id === issue)).toBe(true)
        expect(rows[1]).toMatchObject({ mentions: [viewer], details: { names: ['Ann'] }, shared_with_client: true })
        expect(rows[0]).toMatchObject({ mentions: [], shared_with_client: false })
    })

    it('fills in what an entry leaves out, and keeps no actor', async () => {
        await recordMany([{ client_id: client, area: 'task', action: 'created' }], null)
        expect(await rowsOf(client)).toEqual([
            {
                action: 'created',
                actor_id: null,
                subject_id: null,
                subject_label: '',
                details: {},
                mentions: [],
                shared_with_client: false,
            },
        ])
    })

    it('writes nothing when one entry breaks a check', async () => {
        await expect(
            recordMany([
                { client_id: client, area: 'task', action: 'created', subject_label: 'T-001' },
                { client_id: client, area: 'task', action: 'Bad!', subject_label: 'T-001' },
            ]),
        ).rejects.toThrow()
        expect(await rowsOf(client)).toEqual([])
    })

    it('can’t be called from the browser', async () => {
        await asUser(db, editor, async () => {
            await expect(recordMany([{ client_id: client, area: 'task', action: 'created' }])).rejects.toThrow()
        })
    })
})
