import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { asUser, createClient, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261211000100_client_issues: the client issue log. Issues are numbered per client, resolved_at
 * follows the status, assignees are replaced only when given, and a viewer reads the issues of the clients
 * they're assigned to — never another client's.
 */

let db: TestDb
let editor: string
let viewer: string
let outsider: string
let client: string
let otherClient: string

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
    viewer = await createUser(db, 'viewer@example.com', 'viewer')
    outsider = await createUser(db, 'outsider@example.com', 'viewer')
})

beforeEach(async () => {
    client = await createClient(db, `Client ${Math.random().toString(36).slice(2, 8)}`)
    otherClient = await createClient(db, `Other ${Math.random().toString(36).slice(2, 8)}`)
    await db.query(`insert into public.client_members (client_id, user_id) values ($1, $2)`, [client, viewer])
})

afterAll(async () => {
    await db.close()
})

const save = async (
    fields: Record<string, unknown>,
    issueId: string | null = null,
    assignees: string[] | null = null,
    clientId = client,
    savedBy = viewer,
) => {
    const { rows } = await db.query<{ id: string }>(`select public.save_client_issue($1, $2, $3, $4, $5) as id`, [
        clientId,
        issueId,
        JSON.stringify(fields),
        assignees,
        savedBy,
    ])
    return rows[0].id
}

const issue = async (id: string) =>
    (
        await db.query<{
            number: number
            status: string
            labels: string[]
            resolved_at: string | null
            reported_by: string
            title: string
        }>(`select number, status, labels, resolved_at, reported_by, title from public.client_issues where id = $1`, [
            id,
        ])
    ).rows[0]

describe('client issues', () => {
    it('numbers issues per client and records who reported them', async () => {
        const first = await save({ title: 'API not working', labels: ['live_issue', 'bug', 'bug'] })
        const second = await save({ title: 'Totals are wrong' })
        const elsewhere = await save({ title: 'Elsewhere' }, null, null, otherClient, editor)

        expect((await issue(first)).number).toBe(1)
        expect((await issue(second)).number).toBe(2)
        expect((await issue(elsewhere)).number).toBe(1)
        expect((await issue(first)).reported_by).toBe(viewer)
        // Labels are kept once each, sorted
        expect((await issue(first)).labels).toEqual(['bug', 'live_issue'])
    })

    it('refuses unknown labels and too-short titles', async () => {
        await expect(save({ title: 'Bad label', labels: ['urgent-ish'] })).rejects.toThrow()
        await expect(save({ title: 'x' })).rejects.toThrow()
    })

    it('keeps fields left out, and sets resolved_at when the issue is resolved', async () => {
        const id = await save({ title: 'Slow report', labels: ['performance'] })
        await save({ status: 'in_progress' }, id, null, client, editor)
        expect((await issue(id)).resolved_at).toBeNull()

        await save({ status: 'resolved' }, id, null, client, editor)
        const resolved = await issue(id)
        expect(resolved.status).toBe('resolved')
        expect(resolved.resolved_at).not.toBeNull()
        expect(resolved.title).toBe('Slow report')
        expect(resolved.labels).toEqual(['performance'])

        await save({ status: 'open' }, id, null, client, editor)
        expect((await issue(id)).resolved_at).toBeNull()
    })

    it('replaces assignees only when they are given', async () => {
        const id = await save({ title: 'Assign me' }, null, [editor], client, editor)
        const assignees = async () =>
            (
                await db.query<{ user_id: string }>(
                    `select user_id from public.client_issue_assignees where issue_id = $1`,
                    [id],
                )
            ).rows.map((r) => r.user_id)
        expect(await assignees()).toEqual([editor])
        await save({ priority: 'high' }, id, null, client, editor)
        expect(await assignees()).toEqual([editor])
        await save({ priority: 'high' }, id, [], client, editor)
        expect(await assignees()).toEqual([])
    })

    it('refuses an issue of another client', async () => {
        const id = await save({ title: 'Mine' })
        await expect(save({ status: 'closed' }, id, null, otherClient, editor)).rejects.toThrow(/ISSUE_NOT_FOUND/)
    })

    it('lets a viewer read only the issues of their own clients', async () => {
        const mine = await save({ title: 'Visible to the client' })
        const theirs = await save({ title: 'Another client' }, null, null, otherClient, editor)
        await db.query(`insert into public.client_issue_comments (issue_id, author_id, body) values ($1, $2, 'Hi')`, [
            mine,
            viewer,
        ])
        await db.query(`insert into public.client_issue_comments (issue_id, author_id, body) values ($1, $2, 'Hi')`, [
            theirs,
            editor,
        ])

        const seen = await asUser(db, viewer, async () => ({
            issues: (await db.query<{ id: string }>(`select id from public.client_issues`)).rows.map((r) => r.id),
            comments: (await db.query<{ issue_id: string }>(`select issue_id from public.client_issue_comments`)).rows,
        }))
        expect(seen.issues).toContain(mine)
        expect(seen.issues).not.toContain(theirs)
        expect(seen.comments.every((c) => c.issue_id !== theirs)).toBe(true)

        const outsiders = await asUser(
            db,
            outsider,
            async () =>
                (
                    await db.query(`select id from public.client_issues where client_id in ($1, $2)`, [
                        client,
                        otherClient,
                    ])
                ).rows,
        )
        expect(outsiders).toEqual([])

        const editors = await asUser(
            db,
            editor,
            async () =>
                (
                    await db.query<{ id: string }>(`select id from public.client_issues where id in ($1, $2)`, [
                        mine,
                        theirs,
                    ])
                ).rows,
        )
        expect(editors).toHaveLength(2)
    })

    it('never lets the browser write or call save_client_issue', async () => {
        await asUser(db, editor, async () => {
            await expect(
                db.query(`insert into public.client_issues (client_id, number, title) values ($1, 99, 'Nope')`, [
                    client,
                ]),
            ).rejects.toThrow()
            await expect(
                db.query(`select public.save_client_issue($1, null, '{"title":"Nope"}', null, $2)`, [client, editor]),
            ).rejects.toThrow()
        })
    })
})

describe('files in comments (20261211000500)', () => {
    const attach = async (issueId: string, uploadedBy: string) =>
        (
            await db.query<{ id: string }>(
                `insert into public.client_issue_attachments (issue_id, storage_path, file_name, size_bytes, content_kind, uploaded_by)
                 values ($1, $2, 'screenshot.png', 10, 'binary', $3) returning id`,
                [issueId, `x/issues/${issueId}/${Math.random().toString(36).slice(2)}-screenshot.png`, uploadedBy],
            )
        ).rows[0].id
    const comment = async (issueId: string, author: string, body: string, files: string[]) =>
        (
            await db.query<{ id: string }>(`select public.add_client_issue_comment($1, $2, $3, $4) as id`, [
                issueId,
                author,
                body,
                files,
            ])
        ).rows[0].id

    it('adds a comment with its files, and a screenshot-only comment', async () => {
        const id = await save({ title: 'Screen is blank' })
        const file = await attach(id, viewer)
        const withText = await comment(id, viewer, '  See this  ', [file, file])
        const onlyFile = await comment(id, viewer, '', [await attach(id, viewer)])
        const rows = (
            await db.query<{ id: string; body: string; files: number }>(
                `select c.id, c.body, (select count(*)::int from public.client_issue_attachments a where a.comment_id = c.id) as files
                 from public.client_issue_comments c where c.issue_id = $1`,
                [id],
            )
        ).rows
        expect(rows.find((r) => r.id === withText)).toMatchObject({ body: 'See this', files: 1 })
        expect(rows.find((r) => r.id === onlyFile)).toMatchObject({ body: '', files: 1 })
    })

    it('refuses an empty comment, and files that are someone else’s or already used', async () => {
        const id = await save({ title: 'Totals off' })
        await expect(comment(id, viewer, '   ', [])).rejects.toThrow(/COMMENT_EMPTY/)
        const theirs = await attach(id, editor)
        await expect(comment(id, viewer, 'Mine', [theirs])).rejects.toThrow(/ATTACHMENT_NOT_FOUND/)
        const mine = await attach(id, viewer)
        await comment(id, viewer, 'First', [mine])
        await expect(comment(id, viewer, 'Again', [mine])).rejects.toThrow(/ATTACHMENT_NOT_FOUND/)
        // The refused comments were not kept
        const bodies = (
            await db.query<{ body: string }>(`select body from public.client_issue_comments where issue_id = $1`, [id])
        ).rows.map((r) => r.body)
        expect(bodies).toEqual(['First'])
    })

    it('removes a comment’s files with the comment', async () => {
        const id = await save({ title: 'Crash' })
        const file = await attach(id, viewer)
        const c = await comment(id, viewer, 'Look', [file])
        await db.query(`delete from public.client_issue_comments where id = $1`, [c])
        const left = await db.query(`select 1 from public.client_issue_attachments where id = $1`, [file])
        expect(left.rows).toHaveLength(0)
    })
})
