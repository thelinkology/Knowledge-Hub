'use client'

import { useId, useState } from 'react'
import dayjs from 'dayjs'
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Dialog from '@/components/ui/Dialog'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Switcher from '@/components/ui/Switcher'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import { DeleteIcon } from '@/configs/icons.config'
import { apiDeleteEvent, apiSaveEvent } from '@/services/events'
import {
    EVENT_KINDS,
    EVENT_REPEATS,
    eventKindLabel,
    eventRepeatLabel,
    SaveEventSchema,
    type ClientEvent,
    type SaveEventInput,
} from '@/@types/calendar/ClientEvent'

interface EventDialogProps {
    clientId: string
    /** null = a new event */
    event: ClientEvent | null
    /** A new event's day, and hour when it was picked on the time grid */
    start?: { day: string; hour?: number }
    canManage: boolean
    onClose: () => void
    onChanged: () => void
}

const KIND_OPTIONS = EVENT_KINDS.map((k) => ({ value: k, label: eventKindLabel[k] }))
const REPEAT_OPTIONS = EVENT_REPEATS.map((r) => ({ value: r, label: eventRepeatLabel[r] }))
const pad = (n: number) => String(n).padStart(2, '0')

function toFormData(event: ClientEvent | null, start?: EventDialogProps['start']): SaveEventInput {
    if (event) {
        return {
            title: event.title,
            notes: event.notes,
            kind: event.kind,
            startsOn: event.startsOn,
            endsOn: event.endsOn,
            allDay: !event.startTime,
            startTime: event.startTime,
            endTime: event.endTime,
            location: event.location,
            repeat: event.repeat,
            repeatUntil: event.repeatUntil,
        }
    }
    const day = start?.day ?? dayjs().format('YYYY-MM-DD')
    const hour = start?.hour
    return {
        title: '',
        notes: '',
        kind: 'meeting',
        startsOn: day,
        endsOn: day,
        allDay: hour === undefined,
        startTime: hour === undefined ? '10:00' : `${pad(hour)}:00`,
        endTime: hour === undefined ? '11:00' : `${pad(Math.min(hour + 1, 23))}:${hour === 23 ? '59' : '00'}`,
        location: '',
        repeat: 'none',
        repeatUntil: null,
    }
}

/** Adds, changes or deletes a calendar event (all day or timed; once, weekly or monthly) */
export default function EventDialog({ clientId, event, start, canManage, onClose, onChanged }: EventDialogProps) {
    const id = useId()
    const formId = `${id}-event`
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const form = useForm<SaveEventInput>({
        resolver: zodResolver(SaveEventSchema),
        defaultValues: toFormData(event, start),
    })
    const {
        control,
        formState: { errors, isSubmitting, isDirty },
    } = form
    const allDay = useWatch({ control, name: 'allDay' })
    const repeat = useWatch({ control, name: 'repeat' })
    const busy = isSubmitting || deleting

    const onValid = async (input: SaveEventInput) => {
        try {
            await apiSaveEvent(clientId, event?.id ?? null, input)
            toastSuccess(event ? 'Event saved.' : 'Event added to the calendar.')
            onChanged()
            onClose()
        } catch (error) {
            toastError('The event couldn’t be saved.', error)
        }
    }

    const remove = async () => {
        if (!event) return
        setDeleting(true)
        try {
            await apiDeleteEvent(clientId, event.id)
            toastSuccess('Event deleted.')
            onChanged()
            onClose()
        } catch (error) {
            toastError('The event couldn’t be deleted.', error)
            setDeleting(false)
        }
    }

    const dateField = (name: 'startsOn' | 'endsOn' | 'repeatUntil', label: string) => (
        <FormItem
            label={label}
            htmlFor={`${id}-${name}`}
            invalid={!!errors[name]}
            errorMessage={errors[name]?.message}
            className="mb-0"
        >
            <Controller
                name={name}
                control={control}
                render={({ field }) => (
                    <Input
                        id={`${id}-${name}`}
                        type="date"
                        disabled={!canManage}
                        value={field.value ?? ''}
                        onChange={(e) => {
                            field.onChange(e.target.value)
                            // The end never comes before the start, and a timed event ends the same day
                            if (name === 'startsOn' && (allDay ? form.getValues('endsOn') < e.target.value : true)) {
                                form.setValue('endsOn', e.target.value, { shouldValidate: false })
                            }
                        }}
                        onBlur={field.onBlur}
                    />
                )}
            />
        </FormItem>
    )

    const timeField = (name: 'startTime' | 'endTime', label: string) => (
        <FormItem
            label={label}
            htmlFor={`${id}-${name}`}
            invalid={!!errors[name]}
            errorMessage={errors[name]?.message}
            className="mb-0"
        >
            <Controller
                name={name}
                control={control}
                render={({ field }) => (
                    <Input
                        id={`${id}-${name}`}
                        type="time"
                        step={300}
                        disabled={!canManage}
                        value={field.value ?? ''}
                        onChange={(e) => field.onChange(e.target.value || null)}
                        onBlur={field.onBlur}
                    />
                )}
            />
        </FormItem>
    )

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={busy ? undefined : onClose} closable={!busy} width={620}>
            <h4 className="mb-5 pr-8">{event ? (canManage ? 'Edit event' : event.title) : 'New event'}</h4>
            <FormProvider {...form}>
                <Form id={formId} onSubmit={form.handleSubmit(onValid)} noValidate>
                    <FormItem
                        label="Title"
                        htmlFor={`${id}-title`}
                        invalid={!!errors.title}
                        errorMessage={errors.title?.message}
                    >
                        <Controller
                            name="title"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id={`${id}-title`}
                                    maxLength={200}
                                    disabled={!canManage}
                                    placeholder="For example: Requirements workshop"
                                    autoFocus={!event}
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                    <div className="mb-6 grid gap-4 sm:grid-cols-2">
                        <FormItem label="Type" htmlFor={`${id}-kind`} className="mb-0">
                            <Controller
                                name="kind"
                                control={control}
                                render={({ field }) => (
                                    <Select
                                        inputId={`${id}-kind`}
                                        isDisabled={!canManage}
                                        isSearchable={false}
                                        options={KIND_OPTIONS}
                                        value={KIND_OPTIONS.find((o) => o.value === field.value)}
                                        onChange={(option) => option && field.onChange(option.value)}
                                    />
                                )}
                            />
                        </FormItem>
                        <div className="flex items-end gap-3 pb-2">
                            <Controller
                                name="allDay"
                                control={control}
                                render={({ field }) => (
                                    <Switcher
                                        id={`${id}-allday`}
                                        disabled={!canManage}
                                        checked={field.value}
                                        onChange={(checked) => field.onChange(checked)}
                                    />
                                )}
                            />
                            <label htmlFor={`${id}-allday`} className="text-sm font-semibold">
                                All day
                            </label>
                        </div>
                    </div>
                    <div className="mb-6 grid gap-4 sm:grid-cols-2">
                        {dateField('startsOn', allDay ? 'Starts' : 'Date')}
                        {allDay ? (
                            dateField('endsOn', 'Ends')
                        ) : (
                            <div className="grid grid-cols-2 gap-3">
                                {timeField('startTime', 'From')}
                                {timeField('endTime', 'To')}
                            </div>
                        )}
                    </div>
                    {!allDay && errors.endsOn && (
                        <p className="-mt-4 mb-4 text-xs text-error">{errors.endsOn.message}</p>
                    )}
                    <div className="mb-6 grid gap-4 sm:grid-cols-2">
                        <FormItem label="Repeats" htmlFor={`${id}-repeat`} className="mb-0">
                            <Controller
                                name="repeat"
                                control={control}
                                render={({ field }) => (
                                    <Select
                                        inputId={`${id}-repeat`}
                                        isDisabled={!canManage}
                                        isSearchable={false}
                                        options={REPEAT_OPTIONS}
                                        value={REPEAT_OPTIONS.find((o) => o.value === field.value)}
                                        onChange={(option) => option && field.onChange(option.value)}
                                    />
                                )}
                            />
                        </FormItem>
                        {repeat !== 'none' && dateField('repeatUntil', 'Until')}
                    </div>
                    <FormItem label="Where" htmlFor={`${id}-location`}>
                        <Controller
                            name="location"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id={`${id}-location`}
                                    maxLength={300}
                                    disabled={!canManage}
                                    placeholder="Room, Teams link or address (optional)"
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                    <FormItem label="Notes" htmlFor={`${id}-notes`} className="mb-0">
                        <Controller
                            name="notes"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id={`${id}-notes`}
                                    textArea
                                    rows={3}
                                    maxLength={5000}
                                    disabled={!canManage}
                                    placeholder="Agenda, who's coming… (optional)"
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                </Form>
            </FormProvider>
            {event?.createdByName && <p className="mt-4 text-xs text-gray-500">Added by {event.createdByName}</p>}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
                {event && canManage && (
                    <Button
                        type="button"
                        variant="plain"
                        icon={<DeleteIcon />}
                        className="text-error sm:mr-auto"
                        disabled={busy}
                        onClick={() => setConfirmDelete(true)}
                    >
                        Delete event
                    </Button>
                )}
                <Button type="button" variant="plain" onClick={onClose} disabled={busy}>
                    {canManage ? 'Cancel' : 'Close'}
                </Button>
                {canManage && (
                    <Button
                        type="submit"
                        form={formId}
                        variant="solid"
                        loading={isSubmitting}
                        disabled={deleting || (!!event && !isDirty)}
                    >
                        {event ? 'Save changes' : 'Add event'}
                    </Button>
                )}
            </div>
            <ConfirmDialog
                isOpen={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                type="danger"
                title={`Delete “${event?.title ?? 'this event'}”?`}
                confirmText="Delete"
                loading={deleting}
                onConfirm={() => void remove()}
            >
                {event?.repeat !== 'none'
                    ? 'Every occurrence of this repeating event is removed from the calendar.'
                    : 'The event is removed from the calendar.'}
            </ConfirmDialog>
        </Dialog>
    )
}
