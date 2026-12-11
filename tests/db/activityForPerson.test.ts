import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { asUser, createClient, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261211000800_activity_for_person: Home's "Updates for you". An entry concerns a person when it
 * mentions them or is about an issue they reported or are assigned to; their own actions are left out; a
 * client's viewer reads only shared entries of their own clients; newest first, limited.
 */

let db: TestDb
let editor: string
let colleague: string
let viewer: string
let client: string
let otherClient: string

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
    colleague = await createUser(db, 'colleague@example.com', 'editor')
    viewer = await createUser(db, 'viewer@example.com', 'viewer')
})

beforeEach(async () => {
    await db.query(`delete from public.client_activity`)
    client = await createClient(db, `Client ${Math.random().toString(36).slice(2, 8)}`)
    otherClient = await createClient(db, `Other ${Math.random().toString(36).slice(2, 8)}`)
    await db.query(`insert into public.client_members (client_id, user_id) values ($1, $2)`, [client, viewer])
})

afterAll(async () => {
    await db.close()
})

const reportIssue = async (clientId: string, reportedBy: string, assignees: string[] = []) => {
    const { rows } = await db.query<{ id: string }>(`select public.save_client_issue($1, null, $2, $3, $4) as id`, [
        clientId,
        JSON.stringify({ title: 'Report shows old numbers' }),
        assignees,
        reportedBy,
    ])
    return rows[0].id
}

const record = (
    clientId: string,
    actor: string,
    entry: { area?: string; action: string; subject?: string | null; shared?: boolean; mentions?: string[] },
) =>
    db.query(`select public.record_client_activity($1, $2)`, [
        actor,
        JSON.stringify([
            {
                client_id: clientId,
                area: entry.area ?? 'issue',
                action: entry.action,
                subject_id: entry.subject ?? null,
                subject_label: 'ISS-001',
                mentions: entry.mentions ?? [],
                shared_with_client: entry.shared ?? true,
            },
        ]),
    ])

const updatesFor = async (userId: string, clientIds: string[] | null, limit = 8) =>
    (
        await db.query<{ action: string; client_id: string; client_name: string; actor_name: string }>(
            `select action, client_id, client_name, actor_name from public.activity_for_person($1, $2, $3)`,
            [userId, clientIds, limit],
        )
    ).rows

describe('activity_for_person', () => {
    it('finds mentions and activity on the issues a person reported or is assigned to, newest first', async () => {
        const reported = await reportIssue(client, viewer)
        const assigned = await reportIssue(client, colleague, [editor])
        const unrelated = await reportIssue(client, colleague)

        await record(client, colleague, { action: 'status_changed', subject: reported })
        await record(client, colleague, { action: 'commented', subject: assigned })
        await record(client, colleague, { action: 'commented', subject: unrelated })
        await record(client, colleague, { area: 'task', action: 'commented', shared: false, mentions: [editor] })

        const editors = await updatesFor(editor, null)
        expect(editors.map((r) => r.action)).toEqual(['commented', 'commented'])
        expect(editors[0]).toMatchObject({ client_id: client, actor_name: expect.any(String) })
        expect(editors[0].client_name).toMatch(/^Client /)

        expect((await updatesFor(viewer, [client])).map((r) => r.action)).toEqual(['status_changed'])
    })

    it('leaves out the person’s own actions', async () => {
        const reported = await reportIssue(client, viewer)
        await record(client, viewer, { action: 'commented', subject: reported })
        await record(client, viewer, { action: 'assigned', subject: reported, mentions: [viewer] })
        expect(await updatesFor(viewer, [client])).toEqual([])
    })

    it('shows a client’s viewer only shared entries of their own clients', async () => {
        const reported = await reportIssue(client, viewer)
        const elsewhere = await reportIssue(otherClient, viewer)
        // Internal: not shared, even though it is about their issue and mentions them
        await record(client, colleague, { action: 'deleted', subject: reported, shared: false, mentions: [viewer] })
        await record(client, colleague, { area: 'task', action: 'commented', shared: false, mentions: [viewer] })
        // Another client's (they were moved off it)
        await record(otherClient, colleague, { action: 'commented', subject: elsewhere, mentions: [viewer] })
        await record(client, colleague, { action: 'commented', subject: reported })

        expect((await updatesFor(viewer, [client])).map((r) => r.action)).toEqual(['commented'])
        expect(await updatesFor(viewer, [])).toEqual([])
    })

    it('keeps the limit between 1 and 50', async () => {
        const reported = await reportIssue(client, viewer)
        for (let i = 0; i < 3; i++) await record(client, colleague, { action: 'commented', subject: reported })
        expect(await updatesFor(viewer, [client], 2)).toHaveLength(2)
        expect(await updatesFor(viewer, [client], 0)).toHaveLength(1)
    })

    it('can’t be called from the browser', async () => {
        await asUser(db, viewer, async () => {
            await expect(updatesFor(viewer, null)).rejects.toThrow()
        })
    })
})
