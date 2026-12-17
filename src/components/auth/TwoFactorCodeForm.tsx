'use client'

import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Form, FormItem } from '@/components/ui/Form'
import OneTimeCodeInput from './OneTimeCodeInput'
import { authMessages } from '@/configs/authMessages.config'
import { TwoFactorCodeInputSchema, type TwoFactorCodeInput } from '@/@types/auth/TwoFactor'

interface TwoFactorCodeFormProps {
    /** The form's id, for a submit button outside it (`<Button form={id}>`, `ConfirmDialog confirmForm`) */
    id: string
    onValid: (input: TwoFactorCodeInput) => Promise<void>
    autoFocus?: boolean
}

/** A form with one field: the 6-digit code from the authenticator app. Submitted by a button the caller places. */
export default function TwoFactorCodeForm({ id, onValid, autoFocus }: TwoFactorCodeFormProps) {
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
                            <OneTimeCodeInput
                                id={fieldId}
                                className="max-w-48"
                                autoFocus={autoFocus}
                                invalid={!!errors.code}
                                {...field}
                            />
                        )}
                    />
                </FormItem>
            </Form>
        </FormProvider>
    )
}
