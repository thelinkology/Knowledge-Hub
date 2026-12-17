import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import AuthLayout from '@/components/auth/AuthLayout'
import ResetPasswordCard from '@/components/auth/ResetPasswordCard'
import SetupRequired from '@/components/shared/SetupRequired'
import { isSupabaseConfigured } from '@/server/data/supabase/config'
import { getAuthState } from '@/server/actions/auth'
import { resetPasswordPath, twoFactorPath } from '@/configs/app.config'
import { RETURN_TO_URL_KEY } from '@/constants/auth.constant'

export const metadata: Metadata = { title: 'Choose a new password' }

/**
 * Reached from a reset email: the link signed the person in, so they can set a new password here. With
 * two-factor sign-in they enter their code first (the link alone is one factor).
 */
export default async function ResetPasswordPage() {
    if (!isSupabaseConfigured()) return <SetupRequired />
    const state = await getAuthState()
    if (state.status === 'twoFactorRequired') {
        redirect(`${twoFactorPath}?${RETURN_TO_URL_KEY}=${encodeURIComponent(resetPasswordPath)}`)
    }
    return (
        <AuthLayout>
            <ResetPasswordCard hasSession={state.status === 'signedIn'} />
        </AuthLayout>
    )
}
