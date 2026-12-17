import 'server-only'
import { createHash } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { asObject } from '@/server/data/supabase/json'
import { TooManyRequestsError } from '@/@types/errors'

/*
 * Rate limits shared by every server instance (public.hit_rate_limit, a fixed window per key). Keys are
 * hashed so no raw IP address or email is stored. If the limiter itself is unavailable, requests are let
 * through (and logged) rather than locking everyone out.
 */

export interface Limit {
    /** Requests allowed per window */
    max: number
    windowSeconds: number
}

export const LIMITS = {
    signInPerIp: { max: 20, windowSeconds: 300 },
    signInPerEmail: { max: 8, windowSeconds: 300 },
    emailPerIp: { max: 6, windowSeconds: 900 },
    emailPerAddress: { max: 3, windowSeconds: 900 },
    resetPerIp: { max: 10, windowSeconds: 900 },
    /**
     * Two-factor codes checked (signing in, turning it on or off). A guess hits one in ~330,000 (a code is good for
     * about 90 seconds), so per person: 5 per 5 minutes, and 20 a day whatever the device — weeks of trying stay
     * well under a 1 % chance. Supabase Auth limits MFA checks too.
     */
    twoFactorPerIp: { max: 30, windowSeconds: 300 },
    twoFactorPerUser: { max: 5, windowSeconds: 300 },
    twoFactorPerUserDaily: { max: 20, windowSeconds: 86400 },
    /** Authenticator-app set-ups started (each makes a factor in Supabase) */
    twoFactorSetupPerUser: { max: 10, windowSeconds: 3600 },
    clientErrorsPerIp: { max: 20, windowSeconds: 60 },
    searchPerUser: { max: 120, windowSeconds: 60 },
    invitePerUser: { max: 20, windowSeconds: 3600 },
    /** Administrators emailing sign-in links */
    signInLinkPerUser: { max: 30, windowSeconds: 3600 },
    /** Administrators showing agent API keys again */
    revealKeyPerUser: { max: 30, windowSeconds: 3600 },
    /** Copilot Studio and other agents, per API key */
    agentPerKey: { max: 300, windowSeconds: 60 },
    generateBrdsPerUser: { max: 30, windowSeconds: 3600 },
    /** Files uploaded to client folders (each file is one prepared upload) */
    clientFileUploadPerUser: { max: 300, windowSeconds: 3600 },
    /** Issues reported, comments and attachments on the issue log (client viewers can do these) */
    issueReportPerUser: { max: 30, windowSeconds: 3600 },
    issueCommentPerUser: { max: 120, windowSeconds: 3600 },
    issueAttachmentPerUser: { max: 60, windowSeconds: 3600 },
    /** Questions asked in Chat (each is billed by Anthropic) */
    chatPerUser: { max: 60, windowSeconds: 3600 },
} satisfies Record<string, Limit>

const hash = (value: string) => createHash('sha256').update(value).digest('base64url').slice(0, 22)

/** The caller's IP (Vercel sets x-forwarded-for), hashed */
export function ipKey(req: NextRequest) {
    const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    return hash(forwarded || req.headers.get('x-real-ip') || 'unknown')
}

export const emailKey = (email: string) => hash(email.trim().toLowerCase())

/** Counts one request; throws 429 (with retryAfter seconds) when over the limit */
export async function enforceRateLimit(scope: keyof typeof LIMITS, subject: string) {
    const limit = LIMITS[scope]
    const result = await supabaseAdmin().rpc('hit_rate_limit', {
        p_key: `${scope}:${subject}`,
        p_window_seconds: limit.windowSeconds,
        p_max: limit.max,
    })
    if (result.error) {
        console.error('[rate-limit] unavailable, allowing request', scope, result.error.message)
        return { remaining: null }
    }
    const o = asObject(result.data)
    if (o.allowed === false) {
        const retryAfter = Number(o.retryAfter ?? limit.windowSeconds)
        const minutes = Math.max(1, Math.ceil(retryAfter / 60))
        throw new TooManyRequestsError(
            `Too many tries in a short time. Please wait about ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`,
            'RATE_LIMITED',
            { retryAfter },
        )
    }
    return { remaining: Number(o.remaining ?? 0) }
}

/** How many requests are left in the current window, without counting one */
export async function peekRemaining(scope: keyof typeof LIMITS, subject: string) {
    const limit = LIMITS[scope]
    const windowStart = new Date(Math.floor(Date.now() / 1000 / limit.windowSeconds) * limit.windowSeconds * 1000)
    const { data } = await supabaseAdmin()
        .from('rate_limit_hits')
        .select('hits')
        .eq('key', `${scope}:${subject}`)
        .eq('window_start', windowStart.toISOString())
        .maybeSingle()
    return Math.max(0, limit.max - (data?.hits ?? 0))
}
