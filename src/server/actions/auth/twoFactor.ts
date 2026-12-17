import 'server-only'
import { createUserClient, type UserSupabaseClient } from '@/server/data/supabase/server'
import { recordAudit } from '@/server/actions/audit'
import { authError, authErrorFor, getAuthState, isTwoFactorRequiredFor } from '@/server/actions/auth'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { isTwoFactorRequired } from '@/server/security/twoFactor'
import { ConflictError } from '@/@types/errors'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { ConfirmTwoFactorInput, TwoFactorCodeInput, TwoFactorSetup } from '@/@types/auth/TwoFactor'
import { portalName } from '@/configs/app.config'

/*
 * Two-factor sign-in, for every role: an authenticator app (TOTP) as Supabase Auth's MFA factor. Everything
 * here acts through the person's own session, so Supabase itself makes sure a factor is theirs; passing a code
 * raises the session to aal2, which getAuthState reads from the verified token. Optional unless required — for
 * everyone (TWO_FACTOR_ENABLED) or for one account (an administrator's toggle on Users & roles): then people
 * without an app set one up during sign-in, and can't turn theirs off.
 * Administrators remove someone's factors with resetUserTwoFactor (actions/users).
 */

/** The name the factor carries in Supabase (one per person) */
const FACTOR_NAME = 'Authenticator app'

/** Who sets up an app: a signed-in person (My profile → Security), or one the hub sends to set up during sign-in */
type Enroller = SessionUser | string

const enrollerId = (enroller: Enroller) => (typeof enroller === 'string' ? enroller : enroller.id)

/** The person's verified authenticator app, if they have one; and every factor, for clearing abandoned set-ups */
async function readFactors(supabase: UserSupabaseClient) {
    const { data, error } = await supabase.auth.mfa.listFactors()
    if (error) throw authErrorFor(error)
    return { verified: data.totp[0] ?? null, all: data.all }
}

/** Counts one code attempt against the person's limits (5 per 5 minutes, 20 a day), before it's checked */
async function limitCodeAttempts(userId: string) {
    await enforceRateLimit('twoFactorPerUser', userId)
    await enforceRateLimit('twoFactorPerUserDaily', userId)
}

/** Checks a code against the factor; a right code raises the session to aal2 (new session cookies) */
async function checkCode(supabase: UserSupabaseClient, factorId: string, code: string) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code })
    if (error) throw authErrorFor(error)
}

/**
 * The sign-in's second step: the password (or an email link) was right, now the code. Already through →
 * nothing to do; signed out (the session ended) → a 400 asking them to sign in again, not a 401, so the page
 * can say so. Rate-limited per person on top of the route's limit per device.
 */
export async function verifySignInCode({ code }: TwoFactorCodeInput) {
    const state = await getAuthState()
    if (state.status === 'signedIn') return
    if (state.status === 'signedOut' || state.step !== 'code') throw authError('TWO_FACTOR_SESSION_MISSING')
    await limitCodeAttempts(state.userId)
    const supabase = await createUserClient()
    const { verified } = await readFactors(supabase)
    if (!verified) throw authError('TWO_FACTOR_SESSION_MISSING')
    await checkCode(supabase, verified.id, code)
}

/**
 * For /api/auth/two-factor/setup: the person being sent to set up an app during sign-in (required of them, no
 * app yet). Anyone else is refused with a 400 the page can explain.
 */
export async function requireSetupDuringSignIn(): Promise<string> {
    const state = await getAuthState()
    if (state.status === 'twoFactorRequired' && state.step === 'setup') return state.userId
    throw authError('TWO_FACTOR_SESSION_MISSING')
}

/**
 * Starts adding an authenticator app: returns the QR code and key to put in the app. Nothing is on until
 * confirmTwoFactorSetup checks the first code. A set-up left unfinished earlier is cleared first.
 */
export async function startTwoFactorSetup(enroller: Enroller): Promise<TwoFactorSetup> {
    await enforceRateLimit('twoFactorSetupPerUser', enrollerId(enroller))
    const supabase = await createUserClient()
    const { verified, all } = await readFactors(supabase)
    if (verified) throw new ConflictError('Two-factor sign-in is already on.', 'TWO_FACTOR_ON')
    for (const factor of all.filter((f) => f.status === 'unverified')) {
        const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id })
        if (error) throw authErrorFor(error)
    }
    const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: FACTOR_NAME,
        issuer: portalName,
    })
    if (error) throw authErrorFor(error)
    return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret }
}

/** Finishes the set-up: the first code from the app turns two-factor sign-in on (and this session is aal2) */
export async function confirmTwoFactorSetup(enroller: Enroller, { factorId, code }: ConfirmTwoFactorInput) {
    await limitCodeAttempts(enrollerId(enroller))
    const supabase = await createUserClient()
    await checkCode(supabase, factorId, code)
    await recordAudit(enroller, 'user.two_factor_enabled', 'user', enrollerId(enroller), {
        ...(typeof enroller === 'string' ? {} : { name: enroller.name }),
        required: await isTwoFactorRequiredFor(enrollerId(enroller)),
    })
}

/**
 * Turns two-factor sign-in off, with a current code: a session left open on a shared computer isn't enough.
 * Not while it's required of them (an administrator resets a lost phone instead).
 */
export async function turnOffTwoFactor(user: SessionUser, { code }: TwoFactorCodeInput) {
    if (await isTwoFactorRequiredFor(user.id))
        throw new ConflictError(
            isTwoFactorRequired()
                ? 'Two-factor sign-in is required for everyone here, so it can’t be turned off. Lost your phone? Ask an administrator to reset it.'
                : 'An administrator requires two-factor sign-in for your account, so it can’t be turned off. Lost your phone? Ask an administrator to reset it.',
            'TWO_FACTOR_REQUIRED',
        )
    await limitCodeAttempts(user.id)
    const supabase = await createUserClient()
    const { verified } = await readFactors(supabase)
    if (!verified) return
    await checkCode(supabase, verified.id, code)
    const { error } = await supabase.auth.mfa.unenroll({ factorId: verified.id })
    if (error) throw authErrorFor(error)
    await recordAudit(user, 'user.two_factor_disabled', 'user', user.id, { name: user.name })
}
