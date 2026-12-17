'use client'

import { useState } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Tag from '@/components/ui/Tag'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import CopyField from '@/components/admin/integrations/CopyField'
import OneTimeCodeInput from '@/components/auth/OneTimeCodeInput'
import { ResetTwoFactorIcon, TwoFactorIcon } from '@/configs/icons.config'
import { authMessages } from '@/configs/authMessages.config'
import { apiConfirmTwoFactorSetup, apiStartTwoFactorSetup, apiTurnOffTwoFactor } from '@/services/users'
import { TwoFactorCodeInputSchema, type TwoFactorCodeInput, type TwoFactorSetup } from '@/@types/auth/TwoFactor'
import { groupSetupKey } from '@/utils/twoFactor'
import classNames from '@/utils/classNames'

const SETUP_FORM_ID = 'two-factor-setup-form'
const TURN_OFF_FORM_ID = 'two-factor-off-form'

/** A form with one field: the code from the authenticator app */
function CodeForm({ id, onValid }: { id: string; onValid: (input: TwoFactorCodeInput) => Promise<void> }) {
    const form = useForm<TwoFactorCodeInput>({
        resolver: zodResolver(TwoFactorCodeInputSchema),
        defaultValues: { code: '' },
    })
    const {
        control,
        formState: { errors },
    } = form
    const fieldId = `${id}-code`
    return (
        <FormProvider {...form}>
            <Form id={id} onSubmit={form.handleSubmit(onValid)} noValidate>
                <FormItem
                    label={authMessages.twoFactor.codeLabel}
                    htmlFor={fieldId}
                    invalid={!!errors.code}
                    errorMessage={errors.code?.message}
                    className="mb-0"
                >
                    <Controller
                        name="code"
                        control={control}
                        render={({ field }) => (
                            <OneTimeCodeInput id={fieldId} className="max-w-48" invalid={!!errors.code} {...field} />
                        )}
                    />
                </FormItem>
            </Form>
        </FormProvider>
    )
}

/** Adding the authenticator app: scan the QR code (or type the key), then type the first code to turn it on */
function SetUpDialog({
    setup,
    onClose,
    onEnabled,
}: {
    setup: TwoFactorSetup
    onClose: () => void
    onEnabled: () => void
}) {
    const [busy, setBusy] = useState(false)

    const confirm = async ({ code }: TwoFactorCodeInput) => {
        setBusy(true)
        try {
            await apiConfirmTwoFactorSetup({ factorId: setup.factorId, code })
            toastSuccess('Two-factor sign-in is on. Next time you sign in, have your phone handy.')
            onEnabled()
        } catch (error) {
            toastError('Two-factor sign-in wasn’t turned on.', error)
        } finally {
            setBusy(false)
        }
    }

    return (
        <ConfirmDialog
            isOpen
            onClose={onClose}
            title="Turn on two-factor sign-in"
            confirmText="Turn on"
            confirmForm={SETUP_FORM_ID}
            loading={busy}
            width={560}
        >
            <ol className="list-decimal space-y-4 pl-5 text-sm text-gray-700 dark:text-gray-200">
                <li>
                    Open an authenticator app on your phone (Microsoft Authenticator, Google Authenticator, 1Password or
                    similar) and add an account.
                </li>
                <li>
                    Scan this QR code with the app.
                    <div className="mt-2 inline-block rounded-xl border border-gray-200 bg-white p-2 dark:border-gray-600">
                        <img
                            src={setup.qrCode}
                            alt="QR code to add Athena to your authenticator app"
                            width={176}
                            height={176}
                        />
                    </div>
                    <div className="mt-2 text-gray-500 dark:text-gray-400">Can’t scan it? Type this key instead:</div>
                    <CopyField value={groupSetupKey(setup.secret)} what="the set-up key" className="mt-1" />
                </li>
                <li>
                    Type the 6-digit code the app now shows for Athena.
                    <div className="mt-2">
                        <CodeForm id={SETUP_FORM_ID} onValid={confirm} />
                    </div>
                </li>
            </ol>
        </ConfirmDialog>
    )
}

/** Turning it off asks for a current code, so a session left open on a shared computer isn't enough */
function TurnOffDialog({ onClose, onDisabled }: { onClose: () => void; onDisabled: () => void }) {
    const [busy, setBusy] = useState(false)

    const turnOff = async (input: TwoFactorCodeInput) => {
        setBusy(true)
        try {
            await apiTurnOffTwoFactor(input)
            toastSuccess('Two-factor sign-in is off. You’ll sign in with your password only.')
            onDisabled()
        } catch (error) {
            toastError('Two-factor sign-in wasn’t turned off.', error)
        } finally {
            setBusy(false)
        }
    }

    return (
        <ConfirmDialog
            isOpen
            onClose={onClose}
            type="warning"
            title="Turn off two-factor sign-in?"
            confirmText="Turn off"
            confirmForm={TURN_OFF_FORM_ID}
            loading={busy}
        >
            <p className="mb-4">
                Anyone who learns your password will be able to sign in as you. Type the code your authenticator app
                shows to confirm.
            </p>
            <CodeForm id={TURN_OFF_FORM_ID} onValid={turnOff} />
        </ConfirmDialog>
    )
}

/** Every role: turn two-factor sign-in (an authenticator app) on or off for your own account */
export default function TwoFactorSettingsCard({ enabled: enabledAtLoad }: { enabled: boolean }) {
    const [enabled, setEnabled] = useState(enabledAtLoad)
    const [starting, setStarting] = useState(false)
    const [setup, setSetup] = useState<TwoFactorSetup | null>(null)
    const [turningOff, setTurningOff] = useState(false)

    // Started from the button (not when the dialog mounts), so the set-up is asked for exactly once
    const start = async () => {
        setStarting(true)
        try {
            setSetup(await apiStartTwoFactorSetup())
        } catch (error) {
            toastError('Couldn’t start setting up two-factor sign-in.', error)
        } finally {
            setStarting(false)
        }
    }

    return (
        <Card
            className="mt-6 max-w-2xl"
            header={{
                content: (
                    <h5 className="m-0 flex items-center gap-2">
                        Two-factor sign-in
                        <Tag
                            className={classNames(
                                'border-transparent',
                                enabled
                                    ? 'bg-success-subtle text-success'
                                    : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300',
                            )}
                        >
                            {enabled ? 'On' : 'Off'}
                        </Tag>
                    </h5>
                ),
                extra: enabled ? (
                    <Button size="sm" icon={<ResetTwoFactorIcon />} onClick={() => setTurningOff(true)}>
                        Turn off
                    </Button>
                ) : (
                    <Button
                        size="sm"
                        variant="solid"
                        icon={<TwoFactorIcon />}
                        loading={starting}
                        onClick={() => void start()}
                    >
                        Turn on
                    </Button>
                ),
            }}
        >
            <p className="text-sm text-gray-600 dark:text-gray-300">
                {enabled
                    ? 'You sign in with your password and a 6-digit code from the authenticator app on your phone. If you lose your phone or change apps, ask an administrator to reset it.'
                    : 'Each time you sign in, also type a 6-digit code from an authenticator app on your phone. Someone who learns your password still can’t get in.'}
            </p>
            {setup && (
                <SetUpDialog
                    setup={setup}
                    onClose={() => setSetup(null)}
                    onEnabled={() => {
                        setSetup(null)
                        setEnabled(true)
                    }}
                />
            )}
            {turningOff && (
                <TurnOffDialog
                    onClose={() => setTurningOff(false)}
                    onDisabled={() => {
                        setTurningOff(false)
                        setEnabled(false)
                    }}
                />
            )}
        </Card>
    )
}
