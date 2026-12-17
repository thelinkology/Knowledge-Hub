'use client'

import { useState } from 'react'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import TwoFactorSetupSteps from './TwoFactorSetupSteps'
import { TwoFactorIcon } from '@/configs/icons.config'
import { homePath, signInPath, signOutUrl } from '@/configs/app.config'
import { authMessages } from '@/configs/authMessages.config'
import { apiConfirmSignInTwoFactorSetup, apiStartSignInTwoFactorSetup } from '@/services/misc'
import type { TwoFactorCodeInput, TwoFactorSetup } from '@/@types/auth/TwoFactor'
import { getErrorCode, tryGetErrorMessage } from '@/utils/errors'
import { safeReturnPath } from '@/utils/returnTo'

const m = authMessages.twoFactorSetup
const FORM_ID = 'sign-in-two-factor-setup'

/**
 * The sign-in's second step when the hub requires two-factor sign-in (TWO_FACTOR_ENABLED) and the person has no
 * authenticator app yet: set one up, then carry on. Shown after the password (SignInCard) and on /two-factor.
 */
export default function TwoFactorSetupCard({ returnTo }: { returnTo: string | null }) {
    const [setup, setSetup] = useState<TwoFactorSetup | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<{ text: string; code?: string } | null>(null)

    const fail = (e: unknown) => setError({ text: tryGetErrorMessage(e), code: getErrorCode(e) })

    // Asked for from the button (not on mount), so exactly one set-up is started
    const start = async () => {
        setError(null)
        setBusy(true)
        try {
            setSetup(await apiStartSignInTwoFactorSetup())
        } catch (e) {
            fail(e)
        } finally {
            setBusy(false)
        }
    }

    const confirm = async ({ code }: TwoFactorCodeInput) => {
        if (!setup) return
        setError(null)
        setBusy(true)
        try {
            await apiConfirmSignInTwoFactorSetup({ factorId: setup.factorId, code })
            // Full navigation so the server renders the app with the new session cookie
            window.location.assign(safeReturnPath(returnTo, homePath))
        } catch (e) {
            fail(e)
            setBusy(false)
        }
    }

    return (
        <>
            <h1 className="mb-1 text-2xl">{m.title}</h1>
            <p className="mb-6 text-gray-500 dark:text-gray-400">{m.subtitle}</p>
            {error && (
                <Alert showIcon type="danger" className="mb-5">
                    {error.text}
                    {error.code === 'TWO_FACTOR_SESSION_MISSING' && (
                        <a href={signInPath} className="ml-1 font-semibold underline">
                            {authMessages.checkEmail.backToSignIn}
                        </a>
                    )}
                </Alert>
            )}
            {setup ? (
                <>
                    <TwoFactorSetupSteps setup={setup} formId={FORM_ID} onConfirm={confirm} />
                    <Button
                        block
                        variant="solid"
                        type="submit"
                        form={FORM_ID}
                        loading={busy}
                        icon={<TwoFactorIcon />}
                        className="mt-6"
                    >
                        {m.submit}
                    </Button>
                </>
            ) : (
                <Button block variant="solid" loading={busy} icon={<TwoFactorIcon />} onClick={() => void start()}>
                    {m.start}
                </Button>
            )}
            {/* A form post: the route ends the half-finished session and returns to sign-in */}
            <form action={signOutUrl} method="post" className="mt-6 text-center">
                <button type="submit" className="text-sm font-semibold text-primary hover:underline">
                    {authMessages.twoFactor.switchAccount}
                </button>
            </form>
        </>
    )
}
