import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, productId, type TestDb } from './testDb'

/*
 * Migration 20261210000300_library_folders: an asset's folder ('' = top level), at most four levels, with no
 * empty or padded parts. Imported scripts start in their file's folder.
 */

let db: TestDb

beforeAll(async () => {
    db = await createTestDb()
})

afterAll(async () => {
    await db.close()
})

const add = (folder: string) =>
    db.query(`insert into public.library_assets (title, kind, folder) values ('Folder test', 'script', $1)`, [folder])

describe('library folders', () => {
    it('keeps assets at the top level by default', async () => {
        const { rows } = await db.query<{ folder: string }>(
            `insert into public.library_assets (title, kind) values ('No folder', 'script') returning folder`,
        )
        expect(rows[0].folder).toBe('')
    })

    it('accepts folder paths up to four levels', async () => {
        await add('Power BI')
        await add('Power BI/Templates/Finance/2026')
    })

    it('refuses badly formed folders', async () => {
        for (const bad of ['/Power BI', 'Power BI/', 'a//b', ' a', 'a /b', 'a/b/c/d/e']) {
            await expect(add(bad)).rejects.toThrow(/library_assets_folder_check/)
        }
    })

    it('files imported scripts by their folder, four levels at most', async () => {
        const fresh = await createTestDb((file) => file < '20261210000300')
        const acterys = await productId(fresh, 'acterys')
        await fresh.query(
            `insert into public.library_assets (title, kind, product_id, source_path) values
                ('Generator', 'script', $1, 'tools/gl/gen_v2_sql.py'),
                ('Deep', 'script', $1, 'a/b/c/d/e/deep.sql'),
                ('Top', 'script', $1, 'top.sql')`,
            [acterys],
        )
        await fresh.exec(
            readFileSync(join(__dirname, '../../supabase/migrations/20261210000300_library_folders.sql'), 'utf8'),
        )
        const { rows } = await fresh.query<{ title: string; folder: string }>(
            `select title, folder from public.library_assets where source_path is not null order by title`,
        )
        expect(rows).toEqual([
            { title: 'Deep', folder: 'a/b/c/d' },
            { title: 'Generator', folder: 'tools/gl' },
            { title: 'Top', folder: '' },
        ])
        await fresh.close()
    })
})
