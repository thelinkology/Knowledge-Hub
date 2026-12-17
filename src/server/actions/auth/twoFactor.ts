import 'server-only'
import { createUserClient, type UserSupabaseClient } from '@/server/data/supabase/server'
import { recordAudit } from '@/server/actions/audit'
import { authError, authErrorFor, getAuthState } from '@/server/actions/auth'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { assertTwoFactorOn } from '@/server/security/twoFactor'
import { ConflictError } from '@/@types/errors'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { ConfirmTwoFactorInput, TwoFactorCodeInput, TwoFactorSetup } from '@/@types/auth/TwoFactor'
import { portalName } from '@/configs/app.config'

/*
 * Two-factor sign-in, for every role: an authenticator app (TOTP) as Supabase Auth's MFA factor. Everything
 * here acts through the person's own session, so Supabase itself makes sure a factor is theirs; passing a code
 * raises the session to aal2, which getAuthState reads from the verified token. Administrators remove someone's
 * factors with resetUserTwoFactor (actions/users). All of it exists only while the hub has it switched on
 * (TWO_FACTOR_ENABLED).
 */

/** The name the factor carries in Supabase (one per person) */
const FACTOR_NAME = 'Authenticator app'

/** The person's verified authenticator app, if they have one; and every factor, for clearing abandoned set-ups */
async function readFactors(supabase: UserSupabaseClient) {
    const { data, error } = await supabase.auth.mfa.listFactors()
    if (error) throw authErrorFor(error)
    return { verified: data.totp[0] ?? null, all: data.all }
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
    assertTwoFactorOn()
    const state = await getAuthState()
    if (state.status === 'signedIn') return
    if (state.status === 'signedOut') throw authError('TWO_FACTOR_SESSION_MISSING')
    await enforceRateLimit('twoFactorPerUser', state.userId)
    const supabase = await createUserClient()
    const { verified } = await readFactors(supabase)
    if (!verified) throw authError('TWO_FACTOR_SESSION_MISSING')
    await checkCode(supabase, verified.id, code)
}

/**
 * Starts adding an authenticator app (My profile): returns the QR code and key to put in the app. Nothing is
 * on until confirmTwoFactorSetup checks the first code. A set-up left unfinished earlier is cleared first.
 */
export async function startTwoFactorSetup(): Promise<TwoFactorSetup> {
    assertTwoFactorOn()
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
export async function confirmTwoFactorSetup(user: SessionUser, { factorId, code }: ConfirmTwoFactorInput) {
    assertTwoFactorOn()
    await enforceRateLimit('twoFactorPerUser', user.id)
    const supabase = await createUserClient()
    await checkCode(supabase, factorId, code)
    await recordAudit(user, 'user.two_factor_enabled', 'user', user.id, { name: user.name })
}

/** Turns two-factor sign-in off, with a current code: a session left open on a shared computer isn't enough */
export async function turnOffTwoFactor(user: SessionUser, { code }: TwoFactorCodeInput) {
    assertTwoFactorOn()
    await enforceRateLimit('twoFactorPerUser', user.id)
    const supabase = await createUserClient()
    const { verified } = await readFactors(supabase)
    if (!verified) return
    await checkCode(supabase, verified.id, code)
    const { error } = await supabase.auth.mfa.unenroll({ factorId: verified.id })
    if (error) throw authErrorFor(error)
    await recordAudit(user, 'user.two_factor_disabled', 'user', user.id, { name: user.name })
}
