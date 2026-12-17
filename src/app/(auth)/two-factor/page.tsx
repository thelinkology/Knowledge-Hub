import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import AuthLayout from '@/components/auth/AuthLayout'
import TwoFactorSignInCard from '@/components/auth/TwoFactorSignInCard'
import TwoFactorSetupCard from '@/components/auth/TwoFactorSetupCard'
import SetupRequired from '@/components/shared/SetupRequired'
import { isSupabaseConfigured } from '@/server/data/supabase/config'
import { getAuthState } from '@/server/actions/auth'
import { homePath, signInPath } from '@/configs/app.config'
import { RETURN_TO_URL_KEY } from '@/constants/auth.constant'
import { safeReturnPath } from '@/utils/returnTo'

export const metadata: Metadata = { title: 'Enter your code' }

interface TwoFactorPageProps {
    searchParams: Promise<Record<string, string | undefined>>
}

/**
 * The sign-in's second step, when people arrive here rather than from the sign-in form (after an email link, or
 * coming back to a sign-in they didn't finish): the code from their authenticator app, or — when the hub requires
 * two-factor sign-in and they have none — setting one up. Signed out → sign in; already through → on to where
 * they were going.
 */
export default async function TwoFactorPage({ searchParams }: TwoFactorPageProps) {
    if (!isSupabaseConfigured()) return <SetupRequired />
    const returnTo = (await searchParams)[RETURN_TO_URL_KEY] ?? null
    const state = await getAuthState()
    if (state.status === 'signedIn') redirect(safeReturnPath(returnTo, homePath))
    if (state.status === 'signedOut') {
        redirect(returnTo ? `${signInPath}?${RETURN_TO_URL_KEY}=${encodeURIComponent(returnTo)}` : signInPath)
    }
    return (
        <AuthLayout>
            {state.step === 'setup' ? (
                <TwoFactorSetupCard returnTo={returnTo} />
            ) : (
                <TwoFactorSignInCard returnTo={returnTo} />
            )}
        </AuthLayout>
    )
}
