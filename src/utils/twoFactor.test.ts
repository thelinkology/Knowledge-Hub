import { describe, expect, it } from 'vitest'
import { cleanTwoFactorCode, groupSetupKey, isTwoFactorCode, needsFactorLookup, twoFactorStep } from './twoFactor'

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

describe('twoFactorStep', () => {
    it('asks for the code when there is an app and the session hasn’t passed it', () => {
        expect(twoFactorStep({ hasFactor: true, passedCode: false, required: false })).toBe('code')
        expect(twoFactorStep({ hasFactor: true, passedCode: false, required: true })).toBe('code')
        expect(twoFactorStep({ hasFactor: true, passedCode: true, required: true })).toBe('none')
    })

    it('asks for a set-up only when the hub requires it', () => {
        expect(twoFactorStep({ hasFactor: false, passedCode: false, required: true })).toBe('setup')
        // An app removed (an administrator's reset) while the session had passed a code
        expect(twoFactorStep({ hasFactor: false, passedCode: true, required: true })).toBe('setup')
        expect(twoFactorStep({ hasFactor: false, passedCode: false, required: false })).toBe('none')
        expect(twoFactorStep({ hasFactor: null, passedCode: true, required: false })).toBe('none')
    })
})

describe('needsFactorLookup', () => {
    it('skips the lookup only for a session past the code on an optional hub', () => {
        expect(needsFactorLookup({ passedCode: true, required: false })).toBe(false)
        expect(needsFactorLookup({ passedCode: false, required: false })).toBe(true)
        expect(needsFactorLookup({ passedCode: true, required: true })).toBe(true)
    })
})
