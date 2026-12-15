'use client'

import { useId } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import Dialog from '@/components/ui/Dialog'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Switcher from '@/components/ui/Switcher'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import TaskPicker from './TaskPicker'
import useTimeChanges from './useTimeChanges'
import { formatHours, parseHours } from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'
import { SaveTimeEntrySchema, type TimeEntry, type TimeTask } from '@/@types/time/TimeEntry'

const FormSchema = z.object({
    task: z.custom<TimeTask | null>().refine((task) => !!task, 'Pick a task'),
    spentOn: SaveTimeEntrySchema.shape.spentOn,
    hours: z.string().refine((text) => !!parseHours(text), 'Enter hours, like 1:30'),
    note: SaveTimeEntrySchema.shape.note,
    scoped: z.boolean(),
})
type EntryForm = z.input<typeof FormSchema>

interface EntryDialogProps {
    /** null = add time */
    entry: TimeEntry | null
    /** A new entry starts with these */
    day: string
    task?: TimeTask | null
    onClose: () => void
}

/** Adds time by hand, or changes an entry: its task, date, hours, description and whether it draws from the bucket */
export default function EntryDialog({ entry, day, task = null, onClose }: EntryDialogProps) {
    const id = useId()
    const { save } = useTimeChanges()
    const form = useForm<EntryForm>({
        resolver: zodResolver(FormSchema),
        defaultValues: {
            task: entry?.task ?? task,
            spentOn: entry?.spentOn ?? day,
            hours: entry ? formatHours(entry.minutes) : '',
            note: entry?.note ?? '',
            scoped: entry?.scoped ?? true,
        },
    })
    const {
        control,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = form

    const onValid = async ({ task: picked, spentOn, hours, note, scoped }: EntryForm) => {
        const minutes = parseHours(hours)
        if (!picked || !minutes) return
        try {
            await save(entry?.id ?? null, { taskId: picked.id, spentOn, minutes, note: note ?? '', scoped })
            toastSuccess(entry ? 'Time entry saved.' : `${formatHours(minutes)} added to ${picked.code}.`)
            onClose()
        } catch (error) {
            toastError(`The hours couldn’t be saved. ${tryGetErrorMessage(error)}`)
        }
    }

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={isSubmitting ? undefined : onClose} closable={!isSubmitting}>
            <h4 className="mb-5 pr-8">{entry ? 'Edit time entry' : 'Add time'}</h4>
            <FormProvider {...form}>
                <Form onSubmit={handleSubmit(onValid)} noValidate>
                    <FormItem
                        label="Task"
                        htmlFor={`${id}-task`}
                        invalid={!!errors.task}
                        errorMessage={errors.task?.message}
                    >
                        <Controller
                            name="task"
                            control={control}
                            render={({ field }) => (
                                <TaskPicker
                                    inputId={`${id}-task`}
                                    value={field.value ?? null}
                                    onChange={field.onChange}
                                />
                            )}
                        />
                    </FormItem>
                    <div className="grid gap-x-4 sm:grid-cols-2">
                        <FormItem
                            label="Date"
                            htmlFor={`${id}-date`}
                            invalid={!!errors.spentOn}
                            errorMessage={errors.spentOn?.message}
                        >
                            <Controller
                                name="spentOn"
                                control={control}
                                render={({ field }) => <Input id={`${id}-date`} type="date" {...field} />}
                            />
                        </FormItem>
                        <FormItem
                            label="Hours"
                            htmlFor={`${id}-hours`}
                            invalid={!!errors.hours}
                            errorMessage={errors.hours?.message}
                        >
                            <Controller
                                name="hours"
                                control={control}
                                render={({ field }) => (
                                    <Input
                                        id={`${id}-hours`}
                                        placeholder="1.5 or 1:30"
                                        autoComplete="off"
                                        autoFocus={!entry && !!task}
                                        {...field}
                                    />
                                )}
                            />
                        </FormItem>
                    </div>
                    <FormItem
                        label="Description"
                        htmlFor={`${id}-note`}
                        invalid={!!errors.note}
                        errorMessage={errors.note?.message}
                    >
                        <Controller
                            name="note"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id={`${id}-note`}
                                    textArea
                                    rows={3}
                                    maxLength={500}
                                    placeholder="What did you work on? (optional)"
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                    <div className="flex items-start justify-between gap-4 rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-900">
                        <label htmlFor={`${id}-scoped`} className="text-sm">
                            <span className="font-semibold text-gray-900 dark:text-gray-100">Scoped</span>
                            <span className="block text-gray-500 dark:text-gray-400">
                                Scoped hours come out of the client’s hours bucket. Turn this off for work outside it.
                            </span>
                        </label>
                        <Controller
                            name="scoped"
                            control={control}
                            render={({ field }) => (
                                <Switcher
                                    id={`${id}-scoped`}
                                    checked={field.value}
                                    onChange={(checked) => field.onChange(checked)}
                                />
                            )}
                        />
                    </div>
                    <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button type="button" variant="plain" onClick={onClose} disabled={isSubmitting}>
                            Cancel
                        </Button>
                        <Button type="submit" variant="solid" loading={isSubmitting}>
                            {entry ? 'Save changes' : 'Add time'}
                        </Button>
                    </div>
                </Form>
            </FormProvider>
        </Dialog>
    )
}
