'use client'

import { useId } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import Dialog from '@/components/ui/Dialog'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import { apiSaveHourBucket } from '@/services/time'
import { hoursLabel, parseHours, toHours } from '@/utils/timeTracking'
import { SaveHourBucketSchema, type ClientHoursDetail, type HourBucket } from '@/@types/time/TimeEntry'

const MAX_MINUTES = 6_000_000

const FormSchema = z.object({
    name: SaveHourBucketSchema.shape.name,
    hours: z.string().refine((text) => !!parseHours(text, MAX_MINUTES), 'Enter hours, like 100'),
    startsOn: SaveHourBucketSchema.shape.startsOn,
    note: SaveHourBucketSchema.shape.note,
})
type BucketForm = z.input<typeof FormSchema>

interface HourBucketDialogProps {
    clientId: string
    /** null = add hours */
    bucket: HourBucket | null
    today: string
    /** The client's first hours (the suggested name) */
    first: boolean
    onClose: () => void
    onSaved: (detail: ClientHoursDetail) => void
}

/** Adds hours to a client's bucket (the first purchase, a top-up), or corrects a line of it */
export default function HourBucketDialog({ clientId, bucket, today, first, onClose, onSaved }: HourBucketDialogProps) {
    const id = useId()
    const form = useForm<BucketForm>({
        resolver: zodResolver(FormSchema),
        defaultValues: {
            name: bucket?.name ?? (first ? 'Initial hours' : 'Top-up'),
            hours: bucket ? String(toHours(bucket.minutes)) : '',
            startsOn: bucket?.startsOn ?? today,
            note: bucket?.note ?? '',
        },
    })
    const {
        control,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = form

    const onValid = async ({ name, hours, startsOn, note }: BucketForm) => {
        const minutes = parseHours(hours, MAX_MINUTES)
        if (!minutes) return
        try {
            onSaved(
                await apiSaveHourBucket(clientId, bucket?.id ?? null, { name, minutes, startsOn, note: note ?? '' }),
            )
            toastSuccess(bucket ? 'Hours saved.' : `${hoursLabel(minutes)} added to the bucket.`)
            onClose()
        } catch (error) {
            toastError('The hours couldn’t be saved.', error)
        }
    }

    const field = (
        name: keyof BucketForm,
        label: string,
        props: { type?: string; placeholder?: string; textArea?: boolean; rows?: number; maxLength?: number } = {},
    ) => (
        <FormItem label={label} htmlFor={`${id}-${name}`} invalid={!!errors[name]} errorMessage={errors[name]?.message}>
            <Controller
                name={name}
                control={control}
                render={({ field: input }) => (
                    <Input id={`${id}-${name}`} autoComplete="off" {...props} {...input} value={input.value ?? ''} />
                )}
            />
        </FormItem>
    )

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={isSubmitting ? undefined : onClose} closable={!isSubmitting}>
            <h4 className="mb-5 pr-8">{bucket ? 'Edit hours' : 'Add hours to the bucket'}</h4>
            <FormProvider {...form}>
                <Form onSubmit={handleSubmit(onValid)} noValidate>
                    {field('name', 'Name', { placeholder: 'Phase 1, Top-up…', maxLength: 120 })}
                    <div className="grid gap-x-4 sm:grid-cols-2">
                        {field('hours', 'Hours bought', { placeholder: '100' })}
                        {field('startsOn', 'Date', { type: 'date' })}
                    </div>
                    {field('note', 'Note', {
                        textArea: true,
                        rows: 2,
                        maxLength: 500,
                        placeholder: 'SOW or PO number, what it covers… (optional)',
                    })}
                    <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button type="button" variant="plain" onClick={onClose} disabled={isSubmitting}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="solid" loading={isSubmitting}>
                            {bucket ? 'Save changes' : 'Add hours'}
                        </Button>
                    </div>
                </Form>
            </FormProvider>
        </Dialog>
    )
}
