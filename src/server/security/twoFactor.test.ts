import { afterEach, describe, expect, it, vi } from 'vitest'
import { assertTwoFactorOn, isTwoFactorOn } from './twoFactor'

afterEach(() => {
    vi.unstubAllEnvs()
})

describe('TWO_FACTOR_ENABLED', () => {
    it('is off unless switched on', () => {
        vi.stubEnv('TWO_FACTOR_ENABLED', '')
        expect(isTwoFactorOn()).toBe(false)
        for (const value of ['false', '0', 'off', 'no', 'enabled']) {
            vi.stubEnv('TWO_FACTOR_ENABLED', value)
            expect(isTwoFactorOn()).toBe(false)
        }
    })

    it('accepts the usual ways of saying on', () => {
        for (const value of ['true', 'TRUE', ' true ', '1', 'on', 'yes']) {
            vi.stubEnv('TWO_FACTOR_ENABLED', value)
            expect(isTwoFactorOn()).toBe(true)
        }
    })

    it('makes the two-factor actions 404 while off', () => {
        vi.stubEnv('TWO_FACTOR_ENABLED', '')
        expect(() => assertTwoFactorOn()).toThrow(/turned off/)
        vi.stubEnv('TWO_FACTOR_ENABLED', 'true')
        expect(() => assertTwoFactorOn()).not.toThrow()
    })
})
