import 'server-only'
import { cache } from 'react'
import { notFound } from 'next/navigation'
import { cookies } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { createUserClient } from '@/server/data/supabase/server'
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

/**
 * The signed-in user, or null. Verifies the session token (getClaims checks the JWT signature) and
 * reads the role from the database — never from anything the browser sends. Cached per request.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
    if (!isSupabaseConfigured()) return null
    const supabase = await createUserClient()
    const { data: claims } = await supabase.auth.getClaims()
    const userId = claims?.claims?.sub
    if (!userId) return null

    // One round trip: the profile and the person's clients (RLS lets everyone read their own memberships)
    const { data: profile } = await supabase
        .from('profiles')
        .select('id, email, display_name, role, client_members(client_id)')
        .eq('id', userId)
        .maybeSingle()
    if (!profile) return null

    // An administrator viewing the hub as another role: that role and those clients, read-only
    const viewingAs = isAdminRole(profile.role) ? await readViewAs(supabase) : null
    const role = viewingAs?.role ?? profile.role

    // Viewers read shared knowledge plus their own clients'; other roles read every client
    const clientIds = hasPermission(role, 'clients.read')
        ? null
        : (viewingAs?.clientIds ?? profile.client_members.map((m) => m.client_id))

    return {
        id: profile.id,
        email: profile.email,
        name: profile.display_name,
        role,
        permissions: [...rolePermissions[role]],
        clientIds,
        ...(viewingAs ? { viewingAs } : {}),
    }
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

const authError = (code: AuthErrorCode, Kind: typeof DataError = DataError) => new Kind(authMessages.errors[code], code)

const authErrorFor = (error: { name?: string; message: string; status?: number; code?: string }) => {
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
    }
    if (/already registered/i.test(error.message)) return authError('ACCOUNT_EXISTS')
    if (error.status === 400) return authError('INVALID_CREDENTIALS')
    console.error('[auth]', error)
    return authError('AUTH_FAILED')
}

/** Signs in with email and password */
export async function signIn({ login, password }: SignInInput) {
    const supabase = await createUserClient()
    const { error } = await supabase.auth.signInWithPassword({ email: login, password })
    if (error) throw authErrorFor(error)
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

/** Sets a new password for the signed-in user (after following a reset link, which signs them in). */
export async function updatePassword({ password }: ResetPasswordInput) {
    const supabase = await createUserClient()
    const { data } = await supabase.auth.getClaims()
    // A 400 (not 401) so the browser shows the message instead of redirecting to sign-in
    if (!data?.claims?.sub) throw authError('RESET_SESSION_MISSING')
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
 */
export async function verifyEmailLink(params: {
    code?: string | null
    tokenHash?: string | null
    type?: string | null
}) {
    const supabase = await createUserClient()
    if (params.tokenHash && params.type) {
        const { error } = await supabase.auth.verifyOtp({
            token_hash: params.tokenHash,
            type: params.type as EmailLinkType,
        })
        return !error
    }
    if (params.code) {
        const { error } = await supabase.auth.exchangeCodeForSession(params.code)
        return !error
    }
    return false
}
