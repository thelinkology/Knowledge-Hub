import { afterEach, describe, expect, it, vi } from 'vitest'
import { isTwoFactorRequired } from './twoFactor'

afterEach(() => {
    vi.unstubAllEnvs()
})

describe('TWO_FACTOR_ENABLED', () => {
    it('leaves two-factor sign-in optional unless switched on', () => {
        vi.stubEnv('TWO_FACTOR_ENABLED', '')
        expect(isTwoFactorRequired()).toBe(false)
        for (const value of ['false', '0', 'off', 'no', 'enabled']) {
            vi.stubEnv('TWO_FACTOR_ENABLED', value)
            expect(isTwoFactorRequired()).toBe(false)
        }
    })

    it('requires it for everyone when switched on, in the usual ways of saying so', () => {
        for (const value of ['true', 'TRUE', ' true ', '1', 'on', 'yes']) {
            vi.stubEnv('TWO_FACTOR_ENABLED', value)
            expect(isTwoFactorRequired()).toBe(true)
        }
    })
})
