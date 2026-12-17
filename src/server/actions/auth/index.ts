import 'server-only'
import { cache } from 'react'
import { notFound } from 'next/navigation'
import { cookies } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { createUserClient, type UserSupabaseClient } from '@/server/data/supabase/server'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { isTwoFactorRequired } from '@/server/security/twoFactor'
import { isSupabaseConfigured, requireSupabaseConfig } from '@/server/data/supabase/config'
import {
    DataError,
    ForbiddenError,
    ServiceUnavailableError,
    TooManyRequestsError,
    UnauthorizedError,
} from '@/@types/errors'
import { hasPermission, isAdminRole, rolePermissions, type Permission } from '@/@types/auth/Roles'
import type { SessionUser } from '@/@types/auth/SessionUser'
import { VIEW_AS_COOKIE, ViewAsSchema, type ViewingAs } from '@/@types/auth/ViewAs'
import { authMessages, type AuthErrorCode } from '@/configs/authMessages.config'
import type { EmailOnlyInput, ResetPasswordInput, SignInInput } from '@/@types/auth/AuthSchema'
import type { SignInResult } from '@/@types/auth/TwoFactor'
import { twoFactorStep } from '@/utils/twoFactor'

/**
 * Where the visitor stands: signed out; past the password (or email link) but with two-factor sign-in still to
 * do — the code from their authenticator app (`step: 'code'`), or setting one up because the hub requires it
 * (`step: 'setup'`: TWO_FACTOR_ENABLED, or an administrator requires it of this account); or signed in. Only
 * `signedIn` reaches the app: pages send `twoFactorRequired` to /two-factor, and every API route but the
 * two-factor ones treats it as signed out.
 */
export type AuthState =
    | { status: 'signedOut' }
    | { status: 'twoFactorRequired'; step: 'code' | 'setup'; userId: string }
    | { status: 'signedIn'; user: SessionUser }

const SIGNED_OUT: AuthState = { status: 'signedOut' }

/**
 * Whether someone has turned on two-factor sign-in (a verified authenticator app), for a caller without their
 * session (a personal API key). Asked of the database, never of a session cookie, whose user object the browser
 * could edit. `userId` must come from something verified.
 */
export async function hasTwoFactor(userId: string) {
    return unwrap(await supabaseAdmin().rpc('has_two_factor', { p_user: userId }), 'check your two-factor sign-in')
}

/**
 * Whether this person must use two-factor sign-in: everyone must when TWO_FACTOR_ENABLED is on; otherwise those
 * an administrator requires it of (`profiles.two_factor_required`, Users & roles)
 */
export async function isTwoFactorRequiredFor(userId: string) {
    if (isTwoFactorRequired()) return true
    const profile = unwrap(
        await supabaseAdmin().from('profiles').select('two_factor_required').eq('id', userId).maybeSingle(),
        'check your two-factor sign-in',
    )
    return !!profile?.two_factor_required
}

/**
 * The person's own profile, clients and two-factor state, through their own session, in one round trip
 * (`session_profile()`: auth.uid() from the JWT; nobody else's row). null = no profile. A database failure throws
 * rather than reading as "signed out", so an outage can't loop between the sign-in page and the app.
 */
export async function readSessionProfile(supabase: UserSupabaseClient) {
    return unwrapMaybe(await supabase.rpc('session_profile').maybeSingle(), 'load your account')
}

type SessionProfile = NonNullable<Awaited<ReturnType<typeof readSessionProfile>>>

/** Required of this person: of everyone (TWO_FACTOR_ENABLED), or of their account by an administrator */
export const twoFactorRequiredOf = (profile: Pick<SessionProfile, 'two_factor_required'>) =>
    isTwoFactorRequired() || profile.two_factor_required

/**
 * The visitor's sign-in state. Verifies the session token (getClaims checks the JWT signature) and reads the
 * role from the database — never from anything the browser sends. A session that has passed the code says so
 * in its token (`aal2`); a password-only one (`aal1`) is enough only for people without two-factor sign-in who
 * aren't required to use it (TWO_FACTOR_ENABLED, or their account's `two_factor_required`). Whether they have an
 * app is read on every request, so an administrator's reset applies at once, even to a session past the code.
 * One database round trip (plus "View as" for administrators). Cached per request.
 */
export const getAuthState = cache(async (): Promise<AuthState> => {
    if (!isSupabaseConfigured()) return SIGNED_OUT
    const supabase = await createUserClient()
    const { data: claims } = await supabase.auth.getClaims()
    const userId = claims?.claims?.sub
    if (!userId) return SIGNED_OUT

    const profile = await readSessionProfile(supabase)
    // The token's subject and the row must agree (session_profile reads auth.uid() from the same token)
    if (!profile || profile.id !== userId) return SIGNED_OUT
    const step = twoFactorStep({
        hasFactor: profile.two_factor_enabled,
        passedCode: claims.claims.aal === 'aal2',
        required: twoFactorRequiredOf(profile),
    })
    if (step !== 'none') return { status: 'twoFactorRequired', step, userId }

    // An administrator viewing the hub as another role: that role and those clients, read-only
    const viewingAs = isAdminRole(profile.role) ? await readViewAs(supabase) : null
    const role = viewingAs?.role ?? profile.role

    // Viewers read shared knowledge plus their own clients'; other roles read every client
    const clientIds = hasPermission(role, 'clients.read') ? null : (viewingAs?.clientIds ?? profile.client_ids)

    return {
        status: 'signedIn',
        user: {
            id: profile.id,
            email: profile.email,
            name: profile.display_name,
            role,
            permissions: [...rolePermissions[role]],
            clientIds,
            ...(viewingAs ? { viewingAs } : {}),
        },
    }
})

/** The signed-in user, or null (also while a two-factor code is still owed). Cached per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
    const state = await getAuthState()
    return state.status === 'signedIn' ? state.user : null
})

/**
 * The "View as" cookie, if it's well formed and names clients that exist (callers have checked the person is an
 * administrator: for anyone else it's ignored). Unknown clients are dropped; a client account with none left
 * isn't a view at all.
 */
async function readViewAs(supabase: Awaited<ReturnType<typeof createUserClient>>): Promise<ViewingAs | null> {
    const raw = (await cookies()).get(VIEW_AS_COOKIE)?.value
    if (!raw) return null
    let parsed: unknown
    try {
        parsed = JSON.parse(raw)
    } catch {
        return null
    }
    const choice = ViewAsSchema.safeParse(parsed)
    if (!choice.success) return null
    if (choice.data.role !== 'viewer') return { role: choice.data.role, clientIds: [], clientNames: [] }
    const { data: clients } = await supabase.from('clients').select('id, name').in('id', choice.data.clientIds)
    if (!clients?.length) return null
    return { role: 'viewer', clientIds: clients.map((c) => c.id), clientNames: clients.map((c) => c.name) }
}

export async function requireUser(): Promise<SessionUser> {
    const user = await getCurrentUser()
    if (!user) throw new UnauthorizedError()
    return user
}

export function assertPermission(user: SessionUser, permission: Permission) {
    if (!hasPermission(user.role, permission)) throw new ForbiddenError()
}

/**
 * For server pages: the signed-in user if they hold the permission; otherwise a 404 (pages a role
 * can't use simply don't exist for it). The portal layout has already redirected signed-out visitors.
 */
export async function requirePagePermission(permission: Permission): Promise<SessionUser> {
    const user = await getCurrentUser()
    if (!user || !hasPermission(user.role, permission)) notFound()
    return user
}

// ── Sign in / up / out ────────────────────────────────────────────────────────────────────────────
// Every message comes from configs/authMessages.config.ts so the wording lives in one place.

export const authError = (code: AuthErrorCode, Kind: typeof DataError = DataError) =>
    new Kind(authMessages.errors[code], code)

export const authErrorFor = (error: { name?: string; message: string; status?: number; code?: string }) => {
    if (error.name === 'AuthRetryableFetchError' || error.status === 0) {
        return new ServiceUnavailableError(authMessages.errors.AUTH_UNAVAILABLE, 'AUTH_UNAVAILABLE')
    }
    if (error.code === 'over_email_send_rate_limit') {
        return new TooManyRequestsError(authMessages.errors.EMAIL_RATE_LIMITED)
    }
    if (error.status === 429 || error.code?.startsWith('over_')) {
        return new TooManyRequestsError(authMessages.errors.RATE_LIMITED)
    }
    switch (error.code) {
        case 'email_not_confirmed':
            return authError('EMAIL_NOT_CONFIRMED')
        case 'user_already_exists':
        case 'email_exists':
            return authError('ACCOUNT_EXISTS')
        case 'weak_password':
            return authError('WEAK_PASSWORD')
        case 'same_password':
            return authError('SAME_PASSWORD')
        case 'invalid_credentials':
            return authError('INVALID_CREDENTIALS')
        case 'session_not_found':
        case 'session_expired':
            return authError('RESET_SESSION_MISSING')
        // Supabase's built-in email service only sends to the project's team members (set up custom SMTP)
        case 'email_address_not_authorized':
            console.error('[auth] email not sent: set up custom SMTP in Supabase (Authentication → Emails)')
            return authError('EMAIL_NOT_SENT')
        // Two-factor sign-in (Supabase Auth MFA)
        case 'mfa_verification_failed':
        case 'mfa_challenge_expired':
        case 'mfa_verification_rejected':
            return authError('INVALID_TWO_FACTOR_CODE')
        case 'insufficient_aal':
            return authError('TWO_FACTOR_REQUIRED')
        case 'mfa_factor_not_found':
            return authError('TWO_FACTOR_SESSION_MISSING')
        case 'mfa_totp_enroll_not_enabled':
        case 'mfa_totp_verify_not_enabled':
            console.error('[auth] two-factor sign-in: enable TOTP in Supabase (Authentication → Multi-Factor)')
            return authError('TWO_FACTOR_NOT_AVAILABLE')
    }
    if (/already registered/i.test(error.message)) return authError('ACCOUNT_EXISTS')
    if (error.status === 400) return authError('INVALID_CREDENTIALS')
    console.error('[auth]', error)
    return authError('AUTH_FAILED')
}

/**
 * What a session just made (a password, an email link: one factor) still owes: nothing, the code, or setting up
 * an authenticator app (required for everyone, or for this account)
 */
async function stepAfterSignIn(supabase: UserSupabaseClient) {
    // The client now holds the session Supabase just made, so this reads the person who just signed in
    const profile = await readSessionProfile(supabase)
    if (!profile) return 'none' // No profile: getAuthState treats the session as signed out anyway
    return twoFactorStep({
        hasFactor: profile.two_factor_enabled,
        passedCode: false,
        required: twoFactorRequiredOf(profile),
    })
}

/**
 * Signs in with email and password. `step` tells the page what comes next: the app (`none`), the code from their
 * authenticator app (`code`: POST /api/auth/two-factor), or setting one up (`setup`: /api/auth/two-factor/setup).
 */
export async function signIn({ login, password }: SignInInput): Promise<SignInResult> {
    const supabase = await createUserClient()
    const { error } = await supabase.auth.signInWithPassword({ email: login, password })
    if (error) throw authErrorFor(error)
    return { step: await stepAfterSignIn(supabase) }
}

/** Where email links land; `next` is where to go after the link is verified */
const confirmUrl = (origin: string, next: string) => `${origin}/auth/confirm?next=${encodeURIComponent(next)}`

/** Sends the sign-up confirmation email again. Always "succeeds" so it can't reveal who has an account. */
export async function resendConfirmation({ email }: EmailOnlyInput, origin: string) {
    const supabase = await createUserClient()
    const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: confirmUrl(origin, '/?welcome=1') },
    })
    if (error && (error.status === 429 || error.code?.startsWith('over_'))) throw authErrorFor(error)
    if (error) console.warn('[auth] resend', error.code ?? error.message)
}

/**
 * Emails a one-time sign-in link ("magic link") to an EXISTING account: Supabase's "Magic link or OTP"
 * template (supabase/templates/magic_link.html), landing on /auth/confirm, which signs the person in and
 * goes to `next`. Never creates an account. Uses a client without a session, so asking for someone
 * else's link (an administrator) doesn't touch the caller's own session.
 *
 * `reveal` = false (the sign-in page): always "succeeds", so it can't reveal who has an account.
 * `reveal` = true (administrators): Supabase's refusal is reported.
 */
export async function sendSignInLink(email: string, origin: string, { reveal = false, next = '/' } = {}) {
    const { url, publishableKey } = requireSupabaseConfig()
    const supabase = createClient(url, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: confirmUrl(origin, next) },
    })
    if (!error) return
    if (error.status === 429 || error.code?.startsWith('over_')) throw authErrorFor(error)
    if (error.code === 'email_address_not_authorized') {
        console.error('[auth] sign-in link not sent: set up custom SMTP in Supabase (Authentication → Emails)')
        if (reveal) throw authError('EMAIL_NOT_SENT')
        return
    }
    console.warn('[auth] sign-in link', error.code ?? error.message)
    if (reveal) throw authError('AUTH_FAILED')
}

/** Emails a password-reset link. Always "succeeds" so it can't reveal who has an account. */
export async function requestPasswordReset({ email }: EmailOnlyInput, origin: string) {
    const supabase = await createUserClient()
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: confirmUrl(origin, '/reset-password'),
    })
    if (error && (error.status === 429 || error.code?.startsWith('over_'))) throw authErrorFor(error)
    if (error) console.warn('[auth] reset', error.code ?? error.message)
}

/**
 * Sets a new password for the signed-in user (after following a reset link, which signs them in). Someone
 * with two-factor sign-in enters their code first: an emailed link alone can't change the password.
 */
export async function updatePassword({ password }: ResetPasswordInput) {
    const state = await getAuthState()
    // A 400 (not 401) so the browser shows the message instead of redirecting to sign-in
    if (state.status === 'twoFactorRequired') throw authError('TWO_FACTOR_REQUIRED')
    if (state.status === 'signedOut') throw authError('RESET_SESSION_MISSING')
    const supabase = await createUserClient()
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw authErrorFor(error)
}

export async function signOut() {
    const supabase = await createUserClient()
    await supabase.auth.signOut()
    // A "view as" ends with the session
    ;(await cookies()).delete(VIEW_AS_COOKIE)
}

export type EmailLinkType = 'signup' | 'email' | 'recovery' | 'email_change' | 'invite' | 'magiclink'

/**
 * Completes an email link and signs the person in. Our email templates send `token_hash` + `type`,
 * which works on any device (someone can sign up on a laptop and confirm on a phone). Supabase's
 * default templates send a PKCE `code`, which only works in the browser that started — both are handled.
 * `twoFactor`: two-factor sign-in is still to do (the code, or setting up an app on a required hub).
 */
export async function verifyEmailLink(params: {
    code?: string | null
    tokenHash?: string | null
    type?: string | null
}): Promise<{ ok: boolean; twoFactor: boolean }> {
    const supabase = await createUserClient()
    const result =
        params.tokenHash && params.type
            ? await supabase.auth.verifyOtp({ token_hash: params.tokenHash, type: params.type as EmailLinkType })
            : params.code
              ? await supabase.auth.exchangeCodeForSession(params.code)
              : null
    if (!result || result.error || !result.data.user) return { ok: false, twoFactor: false }
    return { ok: true, twoFactor: (await stepAfterSignIn(supabase)) !== 'none' }
}
