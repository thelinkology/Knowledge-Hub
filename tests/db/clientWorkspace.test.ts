import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createClient, createTestDb, createUser, productId, type TestDb } from './testDb'

/*
 * Migration 20261208000100_client_workspace: layered agent instructions with versions, builds and versioned
 * files (one folder per client), the versioned decision log, and who may read them.
 */

let db: TestDb
let editor: string
let viewer: string
let contoso: string
let acterys: string

const SHA = 'a'.repeat(64)

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
    viewer = await createUser(db, 'viewer@example.com')
    contoso = await createClient(db, 'Contoso')
    acterys = await productId(db, 'acterys')
    // The viewer is a member of the client, and still sees none of its workspace
    await db.query(`insert into public.client_members (client_id, user_id) values ($1, $2)`, [contoso, viewer])
})

afterAll(async () => {
    await db.close()
})

const saveInstructions = (clientId: string | null, body: string, expected: number | null) =>
    db.query<{ v: number }>(`select public.save_agent_instructions($1, $2, $3, '', $4, $5) as v`, [
        acterys,
        clientId,
        body,
        editor,
        expected,
    ])

async function build(tag: string, status = 'in_progress') {
    return (
        await db.query<{ id: string }>(
            `insert into public.client_builds (client_id, tag, status) values ($1, $2, $3::public.build_status) returning id`,
            [contoso, tag, status],
        )
    ).rows[0].id
}

const addVersion = (buildId: string | null, path: string, storagePath: string, restoredFrom: number | null = null) =>
    db.query<{ r: { fileId: string; version: number } }>(
        `select public.add_client_file_version($1, $2, $3, $4, 10, $5, 'text', '', '{}', $6, $7) as r`,
        [contoso, buildId, path, storagePath, SHA, restoredFrom, editor],
    )

const saveDecision = (decisionId: string | null, fields: Record<string, unknown>, expected: number | null = null) =>
    db.query<{ id: string }>(`select public.save_client_decision($1, $2, $3, $4, $5) as id`, [
        contoso,
        decisionId,
        JSON.stringify(fields),
        editor,
        expected,
    ])

describe('agent instructions', () => {
    it('keeps general and client instructions apart, each with numbered versions', async () => {
        expect((await saveInstructions(null, 'General v1', 0)).rows[0].v).toBe(1)
        expect((await saveInstructions(null, 'General v2', 1)).rows[0].v).toBe(2)
        expect((await saveInstructions(contoso, 'Contoso v1', 0)).rows[0].v).toBe(1)

        const { rows } = await db.query<{ client_id: string | null; body: string; version: number }>(
            `select client_id, body, version from public.agent_instructions order by client_id nulls first`,
        )
        expect(rows).toEqual([
            { client_id: null, body: 'General v2', version: 2 },
            { client_id: contoso, body: 'Contoso v1', version: 1 },
        ])
        const revisions = await db.query(`select version from public.agent_instruction_revisions`)
        expect(revisions.rows).toHaveLength(3)
    })

    it('refuses a save that started from an older version', async () => {
        await expect(saveInstructions(null, 'Stale', 1)).rejects.toThrow(/INSTRUCTIONS_CHANGED/)
    })
})

describe('builds and files', () => {
    it('adds versions to a file and never overwrites one', async () => {
        const v01 = await build('v01')
        const first = (await addVersion(v01, 'scripts/01_build.sql', `${contoso}/builds/v01/a`)).rows[0].r
        const second = (await addVersion(v01, 'scripts/01_build.sql', `${contoso}/builds/v01/b`)).rows[0].r
        expect(second.fileId).toBe(first.fileId)
        expect([first.version, second.version]).toEqual([1, 2])

        // Restoring version 1 = version 3, pointing at version 1's object
        const restored = (await addVersion(v01, 'scripts/01_build.sql', `${contoso}/builds/v01/a`, 1)).rows[0].r
        expect(restored.version).toBe(3)
        const { rows } = await db.query<{ current_version: number; version: number; storage_path: string }>(
            `select f.current_version, v.version, v.storage_path
             from public.client_files f join public.client_file_versions v on v.id = f.current_version_id
             where f.id = $1`,
            [first.fileId],
        )
        expect(rows[0]).toEqual({ current_version: 3, version: 3, storage_path: `${contoso}/builds/v01/a` })
    })

    it('keeps the same path apart per build and at project level, and flags sync material', async () => {
        const v02 = await build('v02')
        await addVersion(v02, 'scripts/01_build.sql', `${contoso}/builds/v02/a`)
        await addVersion(null, 'sync/schema_dump.sql', `${contoso}/project/sync/a`)
        await addVersion(null, 'docs/sync_report.md', `${contoso}/project/docs/a`)
        const { rows } = await db.query<{ path: string; is_sync: boolean }>(
            `select path, is_sync from public.client_files where build_id is null order by path`,
        )
        expect(rows).toEqual([
            { path: 'docs/sync_report.md', is_sync: false },
            { path: 'sync/schema_dump.sql', is_sync: true },
        ])
    })

    it('freezes delivered builds', async () => {
        const v03 = await build('v03', 'delivered')
        await expect(addVersion(v03, 'docs/readme.md', `${contoso}/builds/v03/a`)).rejects.toThrow(/BUILD_FROZEN/)
    })

    it('refuses a build of another client, and unsafe paths', async () => {
        const other = await createClient(db, 'Fabrikam')
        const foreign = (
            await db.query<{ id: string }>(
                `insert into public.client_builds (client_id, tag) values ($1, 'v01') returning id`,
                [other],
            )
        ).rows[0].id
        await expect(addVersion(foreign, 'docs/a.md', 'x')).rejects.toThrow(/BUILD_NOT_FOUND/)
        await expect(addVersion(null, '../escape.sql', 'x')).rejects.toThrow()
        await expect(addVersion(null, 'sync/.pbi/cache.abf', 'x')).rejects.toThrow()
        await expect(
            db.query(`insert into public.client_builds (client_id, tag) values ($1, 'release-1')`, [contoso]),
        ).rejects.toThrow()
    })
})

describe('decision log', () => {
    it('numbers decisions per client and versions every change', async () => {
        const first = (await saveDecision(null, { title: 'Two approval levels', decidedBy: 'FP&A lead' })).rows[0].id
        const second = (await saveDecision(null, { title: 'Open periods Jan to Jun' })).rows[0].id
        await saveDecision(first, { title: 'Three approval levels', status: 'agreed' }, 1)

        const { rows } = await db.query<{ number: number; title: string; version: number; decided_by: string }>(
            `select number, title, version, decided_by from public.client_decisions where client_id = $1 order by number`,
            [contoso],
        )
        expect(rows).toEqual([
            { number: 1, title: 'Three approval levels', version: 2, decided_by: 'FP&A lead' },
            { number: 2, title: 'Open periods Jan to Jun', version: 1, decided_by: '' },
        ])
        const revisions = await db.query<{ version: number; title: string }>(
            `select version, title from public.client_decision_revisions where decision_id = $1 order by version`,
            [first],
        )
        expect(revisions.rows).toEqual([
            { version: 1, title: 'Two approval levels' },
            { version: 2, title: 'Three approval levels' },
        ])
        expect(second).toBeTruthy()
    })

    it('refuses a stale change and a decision of another client', async () => {
        const id = (await saveDecision(null, { title: 'Scenario names' })).rows[0].id
        await saveDecision(id, { title: 'Scenario names (agreed)' }, 1)
        await expect(saveDecision(id, { title: 'Stale' }, 1)).rejects.toThrow(/DECISION_CHANGED/)
        const other = await createClient(db, 'Northwind')
        await expect(
            db.query(`select public.save_client_decision($1, $2, '{"title":"x"}', null, null)`, [other, id]),
        ).rejects.toThrow(/DECISION_NOT_FOUND/)
    })
})

describe('who reads the workspace', () => {
    const tables = [
        'agent_instructions',
        'agent_instruction_revisions',
        'client_builds',
        'client_files',
        'client_file_versions',
        'client_decisions',
        'client_decision_revisions',
    ]

    it('lets editors read everything', async () => {
        for (const table of tables) {
            const { rows } = await asUser(db, editor, () => db.query(`select 1 from public.${table}`))
            expect(rows.length, table).toBeGreaterThan(0)
        }
    })

    it('shows client viewers nothing, even for their own client', async () => {
        for (const table of tables) {
            const { rows } = await asUser(db, viewer, () => db.query(`select 1 from public.${table}`))
            expect(rows, table).toHaveLength(0)
        }
    })

    it('blocks every browser write and the SQL functions', async () => {
        await expect(
            asUser(db, editor, () =>
                db.query(`insert into public.client_builds (client_id, tag) values ($1, 'v09')`, [contoso]),
            ),
        ).rejects.toThrow()
        await expect(
            asUser(db, editor, () =>
                db.query(`select public.save_agent_instructions($1, null, 'x', '', null, null)`, [acterys]),
            ),
        ).rejects.toThrow()
        await expect(
            asUser(db, editor, () =>
                db.query(`select public.save_client_decision($1, null, '{"title":"xx"}', null, null)`, [contoso]),
            ),
        ).rejects.toThrow()
    })
})
