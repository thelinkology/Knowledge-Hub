import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, productId, type TestDb } from './testDb'

/*
 * Migration 20261208000300_kb_import: one locked collection per imported product knowledge base, and
 * articles / library assets keyed by the file they came from (so importing again updates them).
 */

let db: TestDb
let acterys: string
let collection: string

beforeAll(async () => {
    db = await createTestDb()
    acterys = await productId(db, 'acterys')
    const { rows } = await db.query<{ id: string }>(
        `insert into public.collections (title, product_id, locked, source)
         values ('Acterys knowledge base', $1, true, 'acterys') returning id`,
        [acterys],
    )
    collection = rows[0].id
})

afterAll(async () => {
    await db.close()
})

const addArticle = (path: string | null, collectionId: string | null = collection) =>
    db.query(`insert into public.articles (title, collection_id, source_path) values ('An article', $1, $2)`, [
        collectionId,
        path,
    ])

const addAsset = (path: string, product: string | null = acterys) =>
    db.query(
        `insert into public.library_assets (kind, title, product_id, source_path) values ('script', 'A script', $1, $2)`,
        [product, path],
    )

describe('imported knowledge bases', () => {
    it('allows one collection per source', async () => {
        await expect(
            db.query(`insert into public.collections (title, source) values ('Again', 'acterys')`),
        ).rejects.toThrow(/collections_source_key/)
        await expect(
            db.query(`insert into public.collections (title, source) values ('Bad', 'Not Ok')`),
        ).rejects.toThrow(/check/)
    })

    it('keys articles by their file within the collection', async () => {
        await addArticle('power_bi/pbip_generation.md')
        await addArticle('power_bi/')
        await expect(addArticle('power_bi/pbip_generation.md')).rejects.toThrow(/articles_source_key/)
        // Hand-written articles have no source, as many as you like
        await addArticle(null)
        await addArticle(null)
    })

    it('keys library assets by their file within the product', async () => {
        await addAsset('scripts/demo/01_build.sql')
        await expect(addAsset('scripts/demo/01_build.sql')).rejects.toThrow(/library_assets_source_key/)
        await addAsset('scripts/demo/01_build.sql', await productId(db, 'fabric'))
    })

    it('refuses paths that leave the knowledge base or aren’t plain', async () => {
        for (const bad of ['/etc/passwd', '../secrets.md', 'a/../b.md', 'a\b.md', 'tab\there.md', '']) {
            await expect(addArticle(bad), bad).rejects.toThrow(/check/)
            await expect(addAsset(bad), bad).rejects.toThrow(/check/)
        }
        await addArticle('a..b/ok..md')
    })
})
