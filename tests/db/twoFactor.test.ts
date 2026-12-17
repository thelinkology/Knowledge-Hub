import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migrations 20261217000100_two_factor and 20261217000200_two_factor_required: has_two_factor (does a
 * password-only session need the code?), the per-account requirement, and list_user_accounts' two_factor_enabled
 * and two_factor_required. Only a verified authenticator app (TOTP) counts; only the server (service role) may ask
 * or change. session_profile (20261217000300): the caller’s own row only.
 */

let db: TestDb
let ada: string
let eve: string
let vic: string

const addFactor = (userId: string, status: 'verified' | 'unverified', factorType = 'totp') =>
    db.query(`insert into auth.mfa_factors (user_id, status, factor_type) values ($1, $2, $3)`, [
        userId,
        status,
        factorType,
    ])

const hasTwoFactor = async (userId: string) =>
    (await db.query<{ on: boolean }>(`select public.has_two_factor($1) as on`, [userId])).rows[0].on

beforeAll(async () => {
    db = await createTestDb()
    ada = await createUser(db, 'ada@example.com', 'admin', { display_name: 'Ada Admin' })
    eve = await createUser(db, 'eve@example.com', 'editor', { display_name: 'Eve Editor' })
    vic = await createUser(db, 'vic@example.com', 'viewer', { display_name: 'Vic Viewer' })
    await addFactor(ada, 'verified')
    // A set-up that was started but never confirmed, and a factor type the app can't check
    await addFactor(eve, 'unverified')
    await addFactor(vic, 'verified', 'phone')
})

afterAll(async () => {
    await db.close()
})

describe('has_two_factor', () => {
    it('is on only with a verified authenticator app', async () => {
        expect(await hasTwoFactor(ada)).toBe(true)
        expect(await hasTwoFactor(eve)).toBe(false)
        expect(await hasTwoFactor(vic)).toBe(false)
    })

    it('turns on once a set-up is confirmed, and off when the factor is removed (a reset)', async () => {
        await db.query(`update auth.mfa_factors set status = 'verified' where user_id = $1`, [eve])
        expect(await hasTwoFactor(eve)).toBe(true)
        await db.query(`delete from auth.mfa_factors where user_id = $1`, [eve])
        expect(await hasTwoFactor(eve)).toBe(false)
    })

    it('can’t be called from the browser roles', async () => {
        await expect(asUser(db, ada, () => hasTwoFactor(ada))).rejects.toThrow(/permission denied/)
    })
})

describe('two_factor_required', () => {
    it('is off for new accounts', async () => {
        const { rows } = await db.query<{ two_factor_required: boolean }>(
            `select two_factor_required from public.profiles where id = $1`,
            [vic],
        )
        expect(rows[0].two_factor_required).toBe(false)
    })

    it('can’t be switched off by the person it applies to (no browser writes)', async () => {
        await db.query(`update public.profiles set two_factor_required = true where id = $1`, [eve])
        await asUser(db, eve, () =>
            db.query(`update public.profiles set two_factor_required = false where id = $1`, [eve]),
        ).catch(() => undefined)
        const { rows } = await db.query<{ two_factor_required: boolean }>(
            `select two_factor_required from public.profiles where id = $1`,
            [eve],
        )
        expect(rows[0].two_factor_required).toBe(true)
    })
})

describe('list_user_accounts', () => {
    it('says who has two-factor sign-in on, and who must', async () => {
        const { rows } = await db.query<{
            display_name: string
            two_factor_enabled: boolean
            two_factor_required: boolean
        }>(
            `select display_name, two_factor_enabled, two_factor_required
             from public.list_user_accounts(null, null, null, 0, 25)`,
        )
        expect(rows).toEqual([
            { display_name: 'Ada Admin', two_factor_enabled: true, two_factor_required: false },
            { display_name: 'Eve Editor', two_factor_enabled: false, two_factor_required: true },
            { display_name: 'Vic Viewer', two_factor_enabled: false, two_factor_required: false },
        ])
    })

    it('can’t be called from the browser roles', async () => {
        await expect(
            asUser(db, ada, () => db.query(`select * from public.list_user_accounts(null, null, null, 0, 25)`)),
        ).rejects.toThrow(/permission denied/)
    })
})

describe('session_profile', () => {
    type Row = {
        id: string
        role: string
        client_ids: string[]
        two_factor_enabled: boolean
        two_factor_required: boolean
    }
    const sessionProfile = (userId: string) =>
        asUser(db, userId, async () => (await db.query<Row>(`select * from public.session_profile()`)).rows)

    it('returns the caller’s own profile, clients and two-factor state in one row', async () => {
        const clientId = (
            await db.query<{ id: string }>(
                `insert into public.clients (name, slug) values ('Acme', 'acme') returning id`,
            )
        ).rows[0].id
        await db.query(`insert into public.client_members (client_id, user_id) values ($1, $2)`, [clientId, vic])
        const [own] = await sessionProfile(vic)
        expect(own).toMatchObject({
            id: vic,
            role: 'viewer',
            client_ids: [clientId],
            two_factor_enabled: false,
            two_factor_required: false,
        })
        const [admin] = await sessionProfile(ada)
        expect(admin).toMatchObject({ id: ada, client_ids: [], two_factor_enabled: true })
    })

    it('says when an administrator requires it', async () => {
        const [editor] = await sessionProfile(eve)
        expect(editor.two_factor_required).toBe(true)
    })

    it('returns nothing without a session, and can’t be called anonymously', async () => {
        await db.exec(`set role authenticated`)
        try {
            expect((await db.query(`select * from public.session_profile()`)).rows).toEqual([])
        } finally {
            await db.exec(`reset role`)
        }
        await db.exec(`set role anon`)
        try {
            await expect(db.query(`select * from public.session_profile()`)).rejects.toThrow(/permission denied/)
        } finally {
            await db.exec(`reset role`)
        }
    })
})

describe('two-factor sign-in in row level security (20261217000400)', () => {
    /** Runs `fn` as the user with a JWT at `aal`, the way PostgREST passes claims */
    const asSession = async <T>(userId: string, aal: 'aal1' | 'aal2', fn: () => Promise<T>) => {
        await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: userId, aal })])
        try {
            return await asUser(db, userId, fn)
        } finally {
            await db.exec(`select set_config('request.jwt.claims', '', false)`)
        }
    }
    const ownProfile = async () => (await db.query(`select id from public.profiles where id = auth.uid()`)).rows

    it('hides everything from a password-only session of someone with an authenticator app', async () => {
        expect(await asSession(ada, 'aal1', ownProfile)).toEqual([])
        expect(await asSession(ada, 'aal2', ownProfile)).toEqual([{ id: ada }])
    })

    it('changes nothing for people without one', async () => {
        expect(await asSession(vic, 'aal1', ownProfile)).toEqual([{ id: vic }])
    })

    it('still lets session_profile decide the next step from a password-only session', async () => {
        const rows = await asSession(
            ada,
            'aal1',
            async () =>
                (
                    await db.query<{ two_factor_enabled: boolean }>(
                        `select two_factor_enabled from public.session_profile()`,
                    )
                ).rows,
        )
        expect(rows).toEqual([{ two_factor_enabled: true }])
    })

    it('covers every table with row level security', async () => {
        const { rows } = await db.query<{ tablename: string }>(
            `select t.tablename from pg_tables t
             where t.schemaname = 'public' and t.rowsecurity
               and not exists (
                   select 1 from pg_policies p
                   where p.schemaname = 'public' and p.tablename = t.tablename
                     and p.policyname = 'two-factor sign-in passed' and p.permissive = 'RESTRICTIVE'
               )`,
        )
        expect(rows.map((r) => r.tablename)).toEqual([])
    })
})
