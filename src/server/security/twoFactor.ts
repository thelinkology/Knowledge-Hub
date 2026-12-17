import 'server-only'
import { NotFoundError } from '@/@types/errors'

/**
 * Two-factor sign-in is switched on for the hub with TWO_FACTOR_ENABLED=true (Vercel → Settings → Environment
 * Variables; a redeploy applies a change). Off (unset): nobody is asked for a code, and the profile card, the
 * Users & roles column and the /api two-factor routes are gone. Authenticator apps people already added stay in
 * Supabase, unused, and count again once it's switched back on.
 */
export const isTwoFactorOn = () => /^(1|true|on|yes)$/i.test(process.env.TWO_FACTOR_ENABLED?.trim() ?? '')

/** For the two-factor actions: while it's switched off they don't exist (404) */
export function assertTwoFactorOn() {
    if (!isTwoFactorOn()) throw new NotFoundError('Two-factor sign-in is turned off for this hub.', 'TWO_FACTOR_OFF')
}
