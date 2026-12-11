import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261211000400_user_accounts: list_user_accounts, the Users & roles page's search. Accounts
 * that have signed in are 'active', the others 'invited'; only the server (service role) may call it.
 */

let db: TestDb
let admin: string

beforeAll(async () => {
    db = await createTestDb()
    admin = await createUser(db, 'ada@example.com', 'admin', { display_name: 'Ada Admin' })
    await createUser(db, 'eve@example.com', 'editor', { display_name: 'Eve Editor' })
    await createUser(db, 'vic@example.com', 'viewer', { display_name: 'Vic Viewer' })
    await createUser(db, 'val@other.org', 'viewer', { display_name: 'Val 100%_Viewer' })
    await db.query(
        `update auth.users set last_sign_in_at = now() where email in ('ada@example.com', 'vic@example.com')`,
    )
})

afterAll(async () => {
    await db.close()
})

const list = async (q: string | null, role: string | null, status: string | null, offset = 0, limit = 25) =>
    (
        await db.query<{ display_name: string; last_sign_in_at: string | null; total: string | number }>(
            `select * from public.list_user_accounts($1, $2, $3, $4, $5)`,
            [q, role, status, offset, limit],
        )
    ).rows

describe('list_user_accounts', () => {
    it('lists everyone by name with their last sign-in', async () => {
        const rows = await list(null, null, null)
        expect(rows.map((r) => r.display_name)).toEqual(['Ada Admin', 'Eve Editor', 'Val 100%_Viewer', 'Vic Viewer'])
        expect(rows[0].last_sign_in_at).not.toBeNull()
        expect(rows[1].last_sign_in_at).toBeNull()
        expect(Number(rows[0].total)).toBe(4)
    })

    it('filters by role, status and text (pattern characters are plain text)', async () => {
        expect((await list(null, 'viewer', null)).map((r) => r.display_name)).toEqual(['Val 100%_Viewer', 'Vic Viewer'])
        expect((await list(null, null, 'active')).map((r) => r.display_name)).toEqual(['Ada Admin', 'Vic Viewer'])
        expect((await list(null, null, 'invited')).map((r) => r.display_name)).toEqual([
            'Eve Editor',
            'Val 100%_Viewer',
        ])
        expect((await list('OTHER.org', null, null)).map((r) => r.display_name)).toEqual(['Val 100%_Viewer'])
        expect((await list('%', null, null)).map((r) => r.display_name)).toEqual(['Val 100%_Viewer'])
        expect((await list('_', null, null)).map((r) => r.display_name)).toEqual(['Val 100%_Viewer'])
    })

    it('pages the results and keeps the total', async () => {
        const page = await list(null, null, null, 2, 2)
        expect(page.map((r) => r.display_name)).toEqual(['Val 100%_Viewer', 'Vic Viewer'])
        expect(Number(page[0].total)).toBe(4)
    })

    it('cannot be called from the browser', async () => {
        await asUser(db, admin, async () => {
            await expect(list(null, null, null)).rejects.toThrow()
        })
    })
})
