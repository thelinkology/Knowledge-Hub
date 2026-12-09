import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createTestDb, createUser, productId, type TestDb } from './testDb'

/*
 * Migration 20261209000100_kb_files: a product knowledge base's files exactly as imported (what Claude Code
 * copies into kb/), one row per path, read and written by the server only.
 */

let db: TestDb
let acterys: string
let admin: string

beforeAll(async () => {
    db = await createTestDb()
    acterys = await productId(db, 'acterys')
    admin = await createUser(db, 'admin@example.com', 'admin')
})

afterAll(async () => {
    await db.close()
})

const sha = (c: string) => c.repeat(64)
const addFile = (path: string, sha256 = sha('a'), product = acterys) =>
    db.query(`insert into public.kb_files (product_id, path, sha256, size_bytes) values ($1, $2, $3, 10)`, [
        product,
        path,
        sha256,
    ])

describe('knowledge base files', () => {
    it('has its bucket', async () => {
        const { rows } = await db.query(`select 1 from storage.buckets where id = 'kb-files' and public = false`)
        expect(rows).toHaveLength(1)
    })

    it('keeps one row per path in a product, any file type', async () => {
        await addFile('tools/gl/gen_v2_sql.py')
        await addFile('solutions/gl_planning_v2/kinetiq_palette.png', sha('b'))
        await expect(addFile('tools/gl/gen_v2_sql.py', sha('c'))).rejects.toThrow(/kb_files_product_id_path_key/)
    })

    it('refuses paths that could leave the folder and malformed hashes', async () => {
        await expect(addFile('../x.md')).rejects.toThrow(/check/)
        await expect(addFile('/abs.md')).rejects.toThrow(/check/)
        await expect(addFile('tools/.env')).rejects.toThrow(/check/)
        await expect(addFile('a b.md')).rejects.toThrow(/check/)
        await expect(addFile('ok.md', 'ABC')).rejects.toThrow(/check/)
    })

    it('is invisible in the browser, even to administrators', async () => {
        await expect(asUser(db, admin, () => db.query(`select 1 from public.kb_files`))).rejects.toThrow(
            /permission denied/,
        )
        await expect(
            asUser(db, admin, () =>
                db.query(
                    `insert into public.kb_files (product_id, path, sha256, size_bytes) values ($1, 'x.md', $2, 1)`,
                    [acterys, sha('d')],
                ),
            ),
        ).rejects.toThrow(/permission denied/)
    })

    it('goes with its product', async () => {
        const { rows } = await db.query<{ id: string }>(
            `insert into public.products (code, name) values ('temp-kb', 'Temp') returning id`,
        )
        await addFile('README.md', sha('e'), rows[0].id)
        await db.query(`delete from public.products where id = $1`, [rows[0].id])
        const left = await db.query(`select 1 from public.kb_files where product_id = $1`, [rows[0].id])
        expect(left.rows).toHaveLength(0)
    })
})

describe('replace_kb_files', () => {
    let product: string
    const replace = (files: { path: string; sha256: string; sizeBytes: number; contentKind?: string }[]) =>
        db.query<{ r: { removed: string[] } }>(`select public.replace_kb_files($1, $2::jsonb, $3) as r`, [
            product,
            JSON.stringify(files),
            admin,
        ])
    const held = async () =>
        (
            await db.query<{ path: string; sha256: string; updated_at: string }>(
                `select path, sha256, updated_at::text from public.kb_files where product_id = $1 order by path`,
                [product],
            )
        ).rows

    beforeAll(async () => {
        const { rows } = await db.query<{ id: string }>(
            `insert into public.products (code, name) values ('replace-kb', 'Replace') returning id`,
        )
        product = rows[0].id
    })

    it('makes the product hold exactly the files given', async () => {
        await replace([
            { path: 'README.md', sha256: sha('1'), sizeBytes: 5, contentKind: 'text' },
            { path: 'tools/old.py', sha256: sha('2'), sizeBytes: 5 },
        ])
        const before = await held()
        await db.query(`select pg_sleep(0.01)`)
        const { rows } = await replace([
            { path: 'README.md', sha256: sha('1'), sizeBytes: 5, contentKind: 'text' },
            { path: 'tools/new.py', sha256: sha('3'), sizeBytes: 7 },
        ])
        expect(rows[0].r.removed).toEqual(['tools/old.py'])
        const after = await held()
        expect(after.map((f) => f.path)).toEqual(['README.md', 'tools/new.py'])
        // An unchanged file keeps its row as it was
        expect(after[0].updated_at).toBe(before[0].updated_at)
    })

    it('changes nothing when one file is invalid', async () => {
        await expect(
            replace([
                { path: 'README.md', sha256: sha('4'), sizeBytes: 5 },
                { path: '../escape.md', sha256: sha('5'), sizeBytes: 5 },
            ]),
        ).rejects.toThrow(/check/)
        expect((await held()).map((f) => [f.path, f.sha256])).toEqual([
            ['README.md', sha('1')],
            ['tools/new.py', sha('3')],
        ])
    })

    it('can’t be called from the browser', async () => {
        await expect(
            asUser(db, admin, () => db.query(`select public.replace_kb_files($1, '[]'::jsonb, null)`, [product])),
        ).rejects.toThrow(/permission denied/)
    })
})
