import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createClient, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261210000100_claude_code_setup_guide: the built-in consultant guide is an internal draft in a draft
 * collection, so consultants (editors) and Claude Code read it, and client viewers never do.
 */

const COLLECTION = '5e7a0000-0000-4000-8000-000000000001'
const ARTICLE = '5e7a0000-0000-4000-8000-000000000002'

let db: TestDb
let editor: string
let viewer: string

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
    viewer = await createUser(db, 'viewer@example.com', 'viewer')
    const client = await createClient(db, 'Contoso')
    await db.query(`insert into public.client_members (client_id, user_id) values ($1, $2)`, [client, viewer])
})

afterAll(async () => {
    await db.close()
})

const seen = (userId: string, table: 'articles' | 'collections', id: string) =>
    asUser(db, userId, async () => (await db.query(`select 1 from public.${table} where id = $1`, [id])).rows.length)

describe('Claude Code setup guide', () => {
    it('is shared internal draft knowledge with a first revision', async () => {
        const { rows } = await db.query<{ status: string; audience: string; client_id: string | null; body: string }>(
            `select a.status, a.audience, a.client_id, a.body from public.articles a where a.id = $1`,
            [ARTICLE],
        )
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({ status: 'draft', audience: 'internal', client_id: null })
        expect(rows[0].body).toContain('setx KH_API "https://knowledgehub.link-ui.com/api/v1"')
        const collection = await db.query(`select 1 from public.collections where id = $1 and status = 'draft'`, [
            COLLECTION,
        ])
        expect(collection.rows).toHaveLength(1)
        const revision = await db.query(
            `select 1 from public.article_revisions where article_id = $1 and version = 1`,
            [ARTICLE],
        )
        expect(revision.rows).toHaveLength(1)
    })

    it('is read by consultants, never by client viewers', async () => {
        expect(await seen(editor, 'articles', ARTICLE)).toBe(1)
        expect(await seen(editor, 'collections', COLLECTION)).toBe(1)
        expect(await seen(viewer, 'articles', ARTICLE)).toBe(0)
        expect(await seen(viewer, 'collections', COLLECTION)).toBe(0)
    })
})
