import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261217000100_two_factor: has_two_factor (does a password-only session need the code?) and
 * list_user_accounts' two_factor_enabled. Only a verified authenticator app (TOTP) counts; only the server
 * (service role) may ask.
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

describe('list_user_accounts', () => {
    it('says who has two-factor sign-in on', async () => {
        const { rows } = await db.query<{ display_name: string; two_factor_enabled: boolean }>(
            `select display_name, two_factor_enabled from public.list_user_accounts(null, null, null, 0, 25)`,
        )
        expect(rows).toEqual([
            { display_name: 'Ada Admin', two_factor_enabled: true },
            { display_name: 'Eve Editor', two_factor_enabled: false },
            { display_name: 'Vic Viewer', two_factor_enabled: false },
        ])
    })

    it('can’t be called from the browser roles', async () => {
        await expect(
            asUser(db, ada, () => db.query(`select * from public.list_user_accounts(null, null, null, 0, 25)`)),
        ).rejects.toThrow(/permission denied/)
    })
})
