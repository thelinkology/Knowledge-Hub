'use client'

import { useState } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import { Form, FormItem } from '@/components/ui/Form'
import OneTimeCodeInput from './OneTimeCodeInput'
import { TwoFactorIcon } from '@/configs/icons.config'
import { homePath, signInPath, signOutUrl } from '@/configs/app.config'
import { authMessages } from '@/configs/authMessages.config'
import { apiVerifyTwoFactor } from '@/services/misc'
import { TwoFactorCodeInputSchema, type TwoFactorCodeInput } from '@/@types/auth/TwoFactor'
import { getErrorCode, tryGetErrorMessage } from '@/utils/errors'
import { safeReturnPath } from '@/utils/returnTo'

const m = authMessages.twoFactor

/**
 * The sign-in's second step, for people with two-factor sign-in: the code from their authenticator app. Shown
 * after the password (SignInCard) and on /two-factor (email links, or coming back to a half-finished sign-in).
 */
export default function TwoFactorSignInCard({ returnTo }: { returnTo: string | null }) {
    const [error, setError] = useState<{ text: string; code?: string } | null>(null)
    const form = useForm<TwoFactorCodeInput>({
        resolver: zodResolver(TwoFactorCodeInputSchema),
        defaultValues: { code: '' },
    })
    const {
        control,
        setFocus,
        resetField,
        formState: { errors, isSubmitting },
    } = form

    const onValid = async (input: TwoFactorCodeInput) => {
        setError(null)
        try {
            await apiVerifyTwoFactor(input)
            // Full navigation so the server renders the app with the new session cookie
            window.location.assign(safeReturnPath(returnTo, homePath))
        } catch (e) {
            setError({ text: tryGetErrorMessage(e), code: getErrorCode(e) })
            resetField('code')
            setFocus('code')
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
            <FormProvider {...form}>
                <Form onSubmit={form.handleSubmit(onValid)} noValidate>
                    <FormItem
                        label={m.codeLabel}
                        htmlFor="two-factor-code"
                        invalid={!!errors.code}
                        errorMessage={errors.code?.message}
                    >
                        <Controller
                            name="code"
                            control={control}
                            render={({ field }) => (
                                <OneTimeCodeInput id="two-factor-code" autoFocus invalid={!!errors.code} {...field} />
                            )}
                        />
                    </FormItem>
                    <Button block variant="solid" type="submit" loading={isSubmitting} icon={<TwoFactorIcon />}>
                        {m.submit}
                    </Button>
                </Form>
            </FormProvider>
            <p className="mt-5 text-sm text-gray-500 dark:text-gray-400">{m.lostDevice}</p>
            {/* A form post: the route ends the half-finished session and returns to sign-in */}
            <form action={signOutUrl} method="post" className="mt-4 text-center">
                <button type="submit" className="text-sm font-semibold text-primary hover:underline">
                    {m.switchAccount}
                </button>
            </form>
        </>
    )
}
