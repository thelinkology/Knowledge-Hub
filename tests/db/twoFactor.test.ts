import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migrations 20261217000100_two_factor and 20261217000200_two_factor_required: has_two_factor (does a
 * password-only session need the code?), the per-account requirement, and list_user_accounts' two_factor_enabled
 * and two_factor_required. Only a verified authenticator app (TOTP) counts; only the server (service role) may ask
 * or change.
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
