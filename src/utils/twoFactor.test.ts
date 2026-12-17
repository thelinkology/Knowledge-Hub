import { describe, expect, it } from 'vitest'
import { cleanTwoFactorCode, groupSetupKey, isTwoFactorCode } from './twoFactor'

describe('cleanTwoFactorCode', () => {
    it('keeps the digits of a pasted or spaced code', () => {
        expect(cleanTwoFactorCode(' 123 456 ')).toBe('123456')
        expect(cleanTwoFactorCode('123-456')).toBe('123456')
    })
})

describe('isTwoFactorCode', () => {
    it('accepts exactly six digits', () => {
        expect(isTwoFactorCode('123456')).toBe(true)
        expect(isTwoFactorCode('12345')).toBe(false)
        expect(isTwoFactorCode('1234567')).toBe(false)
        expect(isTwoFactorCode('12345a')).toBe(false)
        expect(isTwoFactorCode('')).toBe(false)
    })
})

describe('groupSetupKey', () => {
    it('groups the key in fours', () => {
        expect(groupSetupKey('ABCDEFGHIJKLMN')).toBe('ABCD EFGH IJKL MN')
        expect(groupSetupKey('ABCD EFGH')).toBe('ABCD EFGH')
        expect(groupSetupKey('')).toBe('')
    })
})
