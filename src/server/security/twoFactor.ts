import 'server-only'

/**
 * Two-factor sign-in is always available: anyone can add an authenticator app (My profile → Security), and
 * then their sign-in asks for its code. TWO_FACTOR_ENABLED=true (Vercel → Settings → Environment Variables; a
 * redeploy applies a change) makes it required for everyone: people without an app set one up right after their
 * password, and nobody can turn theirs off. Unset or anything else: optional.
 */
export const isTwoFactorRequired = () => /^(1|true|on|yes)$/i.test(process.env.TWO_FACTOR_ENABLED?.trim() ?? '')
