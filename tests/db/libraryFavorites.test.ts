import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createAsset, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261214000100_library_favorites: a person's starred library assets. One star per person and asset,
 * each person reads only their own, nobody in the browser writes, and stars go with the asset or the person.
 */

let db: TestDb
let editor: string
let other: string
let asset: string

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
    other = await createUser(db, 'other@example.com', 'editor')
    asset = await createAsset(db, { title: 'GL load script' })
    await db.query(`insert into public.library_favorites (user_id, asset_id) values ($1, $3), ($2, $3)`, [
        editor,
        other,
        asset,
    ])
})

afterAll(async () => {
    await db.close()
})

const starsOf = async (userId: string) =>
    (
        await db.query<{ asset_id: string }>(`select asset_id from public.library_favorites where user_id = $1`, [
            userId,
        ])
    ).rows.map((r) => r.asset_id)

describe('library favorites', () => {
    it('keeps one star per person and asset', async () => {
        await expect(
            db.query(`insert into public.library_favorites (user_id, asset_id) values ($1, $2)`, [editor, asset]),
        ).rejects.toThrow(/library_favorites_pkey/)
    })

    it('lets each person read only their own stars', async () => {
        const rows = await asUser(
            db,
            editor,
            async () => (await db.query<{ user_id: string }>(`select user_id from public.library_favorites`)).rows,
        )
        expect(rows).toEqual([{ user_id: editor }])
    })

    it('refuses writes from the browser', async () => {
        const another = await createAsset(db, { title: 'Another script' })
        await expect(
            asUser(db, editor, () =>
                db.query(`insert into public.library_favorites (user_id, asset_id) values ($1, $2)`, [editor, another]),
            ),
        ).rejects.toThrow(/permission denied|row-level security/)
        await expect(
            asUser(db, editor, () => db.query(`delete from public.library_favorites where user_id = $1`, [editor])),
        ).rejects.toThrow(/permission denied/)
    })

    it('removes the stars with the asset or the person', async () => {
        const doomed = await createAsset(db, { title: 'Doomed' })
        await db.query(`insert into public.library_favorites (user_id, asset_id) values ($1, $2)`, [other, doomed])
        await db.query(`delete from public.library_assets where id = $1`, [doomed])
        expect(await starsOf(other)).toEqual([asset])

        await db.query(`delete from auth.users where id = $1`, [other])
        expect(await starsOf(other)).toEqual([])
        expect(await starsOf(editor)).toEqual([asset])
    })
})
