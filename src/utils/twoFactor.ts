/*
 * Two-factor sign-in helpers shared by the browser and the server. The codes are the 6-digit TOTP codes an
 * authenticator app shows (they change every 30 seconds); Supabase Auth checks them.
 */

export const TWO_FACTOR_CODE_LENGTH = 6

/** What people type or paste ("123 456", "123-456", " 123456 ") → just the digits */
export const cleanTwoFactorCode = (text: string) => text.replace(/[\s-]/g, '')

export const isTwoFactorCode = (text: string) => new RegExp(`^\\d{${TWO_FACTOR_CODE_LENGTH}}$`).test(text)

/** The set-up key in groups of four, easier to read and type into an app by hand ("ABCD EFGH IJKL") */
export const groupSetupKey = (secret: string) =>
    secret
        .replace(/\s/g, '')
        .match(/.{1,4}/g)
        ?.join(' ') ?? ''

/**
 * What a session still owes before it reaches the app: nothing, the code from the person's authenticator app
 * (they have one, the session hasn't passed it), or setting one up (the hub requires it for everyone and they
 * have none yet). `hasFactor` null = not looked up (only allowed when it can't change the answer).
 */
export type TwoFactorStep = 'none' | 'code' | 'setup'

export function twoFactorStep({
    hasFactor,
    passedCode,
    required,
}: {
    hasFactor: boolean | null
    passedCode: boolean
    required: boolean
}): TwoFactorStep {
    if (hasFactor && !passedCode) return 'code'
    if (required && !hasFactor) return 'setup'
    return 'none'
}

/** Whether the factor must be looked up to decide `twoFactorStep` */
export const needsFactorLookup = ({ passedCode, required }: { passedCode: boolean; required: boolean }) =>
    required || !passedCode
