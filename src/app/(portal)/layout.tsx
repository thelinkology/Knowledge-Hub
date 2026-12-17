import { redirect } from 'next/navigation'
import PostLoginLayout from '@/components/template/PostLoginLayout'
import SessionProvider from '@/components/auth/SessionProvider'
import SetupRequired from '@/components/shared/SetupRequired'
import { getAuthState } from '@/server/actions/auth'
import { isSupabaseConfigured } from '@/server/data/supabase/config'
import { signInPath, twoFactorPath } from '@/configs/app.config'
import type { ProviderProps } from '@/@types/common'

/**
 * Every page in the app shell: verifies the session on the server, then provides the user to the client.
 * Someone still owing their two-factor code goes to enter it.
 */
export default async function PortalLayout({ children }: ProviderProps) {
    if (!isSupabaseConfigured()) return <SetupRequired />
    const state = await getAuthState()
    if (state.status === 'twoFactorRequired') redirect(twoFactorPath)
    if (state.status !== 'signedIn') redirect(signInPath)
    return (
        <SessionProvider user={state.user}>
            <PostLoginLayout>{children}</PostLoginLayout>
        </SessionProvider>
    )
}
