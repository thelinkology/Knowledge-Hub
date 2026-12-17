'use client'

import { useState } from 'react'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Tag from '@/components/ui/Tag'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import TwoFactorCodeForm from '@/components/auth/TwoFactorCodeForm'
import TwoFactorSetupSteps from '@/components/auth/TwoFactorSetupSteps'
import { PasswordIcon, ResetTwoFactorIcon, TwoFactorIcon } from '@/configs/icons.config'
import { forgotPasswordPath } from '@/configs/app.config'
import { apiConfirmTwoFactorSetup, apiStartTwoFactorSetup, apiTurnOffTwoFactor } from '@/services/users'
import type { TwoFactorCodeInput, TwoFactorSetup } from '@/@types/auth/TwoFactor'
import type { MyProfile } from '@/@types/users/UserAccount'
import classNames from '@/utils/classNames'

const SETUP_FORM_ID = 'security-two-factor-setup'
const TURN_OFF_FORM_ID = 'security-two-factor-off'

const TAG_ON = 'border-transparent bg-success-subtle text-success'
const TAG_OFF = 'border-transparent bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300'

interface SecuritySettingsProps {
    profile: MyProfile
    /** After two-factor sign-in was turned on or off: reload the profile */
    onChanged: () => void
}

/** Two-factor sign-in: on / off, setting up the app, turning it off with a current code (when the hub allows) */
function TwoFactorSection({ profile, onChanged }: SecuritySettingsProps) {
    const { twoFactorEnabled: enabled, twoFactorRequired: required } = profile
    /** What's open below the status: the set-up steps, or the "turn off" code */
    const [setup, setSetup] = useState<TwoFactorSetup | null>(null)
    const [turningOff, setTurningOff] = useState(false)
    const [busy, setBusy] = useState(false)

    // Asked for from the button (not when the steps mount), so exactly one set-up is started
    const start = async () => {
        setBusy(true)
        try {
            setSetup(await apiStartTwoFactorSetup())
        } catch (error) {
            toastError('Couldn’t start setting up two-factor sign-in.', error)
        } finally {
            setBusy(false)
        }
    }

    const confirm = async ({ code }: TwoFactorCodeInput) => {
        if (!setup) return
        setBusy(true)
        try {
            await apiConfirmTwoFactorSetup({ factorId: setup.factorId, code })
            toastSuccess('Two-factor sign-in is on. Next time you sign in, have your phone handy.')
            setSetup(null)
            onChanged()
        } catch (error) {
            toastError('Two-factor sign-in wasn’t turned on.', error)
        } finally {
            setBusy(false)
        }
    }

    const turnOff = async (input: TwoFactorCodeInput) => {
        setBusy(true)
        try {
            await apiTurnOffTwoFactor(input)
            toastSuccess('Two-factor sign-in is off. You’ll sign in with your password only.')
            setTurningOff(false)
            onChanged()
        } catch (error) {
            toastError('Two-factor sign-in wasn’t turned off.', error)
        } finally {
            setBusy(false)
        }
    }

    const description = enabled
        ? required
            ? 'You sign in with your password and a 6-digit code from the authenticator app on your phone. It’s required for everyone here. Lost your phone or changed apps? Ask an administrator to reset it.'
            : 'You sign in with your password and a 6-digit code from the authenticator app on your phone. Lost your phone or changed apps? Ask an administrator to reset it.'
        : 'Each time you sign in, also type a 6-digit code from an authenticator app on your phone. Someone who learns your password still can’t get in.'

    return (
        <section aria-labelledby="two-factor-title">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <h5 id="two-factor-title" className="m-0 flex items-center gap-2">
                    Two-factor sign-in
                    <Tag className={classNames(enabled ? TAG_ON : TAG_OFF)}>{enabled ? 'On' : 'Off'}</Tag>
                    {required && <Tag className={TAG_OFF}>Required for everyone</Tag>}
                </h5>
                {!enabled && !setup && (
                    <Button
                        size="sm"
                        variant="solid"
                        icon={<TwoFactorIcon />}
                        loading={busy}
                        onClick={() => void start()}
                    >
                        Turn on
                    </Button>
                )}
                {enabled && !required && !turningOff && (
                    <Button size="sm" icon={<ResetTwoFactorIcon />} onClick={() => setTurningOff(true)}>
                        Turn off
                    </Button>
                )}
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300">{description}</p>

            {setup && (
                <div className="mt-4 rounded-2xl border border-gray-200 p-4 dark:border-gray-700">
                    <TwoFactorSetupSteps setup={setup} formId={SETUP_FORM_ID} onConfirm={confirm} />
                    <div className="mt-4 flex justify-end gap-2">
                        <Button size="sm" variant="plain" disabled={busy} onClick={() => setSetup(null)}>
                            Cancel
                        </Button>
                        <Button
                            size="sm"
                            variant="solid"
                            type="submit"
                            form={SETUP_FORM_ID}
                            loading={busy}
                            icon={<TwoFactorIcon />}
                        >
                            Turn on
                        </Button>
                    </div>
                </div>
            )}

            {turningOff && (
                <div className="mt-4 rounded-2xl border border-gray-200 p-4 dark:border-gray-700">
                    <Alert type="warning" showIcon className="mb-4">
                        Anyone who learns your password will be able to sign in as you. Type the code your authenticator
                        app shows to confirm.
                    </Alert>
                    <TwoFactorCodeForm id={TURN_OFF_FORM_ID} onValid={turnOff} autoFocus />
                    <div className="mt-4 flex justify-end gap-2">
                        <Button size="sm" variant="plain" disabled={busy} onClick={() => setTurningOff(false)}>
                            Cancel
                        </Button>
                        <Button size="sm" variant="solid" type="submit" form={TURN_OFF_FORM_ID} loading={busy}>
                            Turn off
                        </Button>
                    </div>
                </div>
            )}
        </section>
    )
}

/** My profile → Security: your password and two-factor sign-in */
export default function SecuritySettings({ profile, onChanged }: SecuritySettingsProps) {
    return (
        <div className="divide-y divide-gray-200 dark:divide-gray-700">
            <section aria-labelledby="password-title" className="pb-6">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                    <h5 id="password-title" className="m-0">
                        Password
                    </h5>
                    {/* The reset flow emails a link, so a change always proves the person reads this inbox */}
                    <a href={forgotPasswordPath}>
                        <Button size="sm" icon={<PasswordIcon />}>
                            Change my password
                        </Button>
                    </a>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-300">We’ll email you a link to choose a new one.</p>
            </section>
            <div className="pt-6">
                <TwoFactorSection profile={profile} onChanged={onChanged} />
            </div>
        </div>
    )
}
