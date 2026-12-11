'use client'

import { useId, useState, type ReactNode } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Dialog from '@/components/ui/Dialog'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import MarkdownBodyEditor from '@/components/shared/editor/MarkdownBodyEditor'
import TaskComments from '@/components/clients/tasks/TaskComments'
import { DeleteIcon } from '@/configs/icons.config'
import { useSWRPeople } from '@/services/clients'
import { apiDeleteTask, apiSaveTask } from '@/services/tasks'
import {
    SaveTaskSchema,
    TASK_KINDS,
    TASK_PRIORITIES,
    TASK_STATUSES,
    taskKindLabel,
    taskPriorityLabel,
    taskStatusLabel,
    type ClientTask,
    type SaveTaskInput,
    type TaskStatus,
} from '@/@types/tasks/ClientTask'
import type { ClientBuild } from '@/@types/clientFiles/ClientWorkspace'
import type { Option } from '@/@types/common'

interface TaskDialogProps {
    clientId: string
    builds: ClientBuild[]
    /** null = a new task, added to the bottom of `newStatus` */
    task: ClientTask | null
    newStatus?: TaskStatus
    canManage: boolean
    onClose: () => void
    /** After a save, delete or comment: reload the board */
    onChanged: () => void
}

const STATUS_OPTIONS = TASK_STATUSES.map((s) => ({ value: s, label: taskStatusLabel[s] }))
const KIND_OPTIONS = TASK_KINDS.map((k) => ({ value: k, label: taskKindLabel[k] }))
const PRIORITY_OPTIONS = TASK_PRIORITIES.map((p) => ({ value: p, label: taskPriorityLabel[p] }))

const toFormData = (task: ClientTask | null, status: TaskStatus): SaveTaskInput => ({
    title: task?.title ?? '',
    details: task?.details ?? '',
    status: task?.status ?? status,
    kind: task?.kind ?? 'task',
    priority: task?.priority ?? 'normal',
    startsOn: task?.startsOn ?? null,
    dueOn: task?.dueOn ?? null,
    buildId: task?.buildId ?? null,
    assigneeIds: task?.assignees.map((a) => a.id) ?? [],
})

/** One labelled row of the dialog: the label on the left, the field on the right (stacked on phones) */
function Row({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
    return (
        <div className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[140px_1fr]">
            <label htmlFor={htmlFor} className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                {label}
            </label>
            <div className="min-w-0">{children}</div>
        </div>
    )
}

/**
 * A task card opened: its fields (assignees, labels, status, due date, build, description) and, once saved,
 * its comment thread. New tasks get a number when they're added.
 */
export default function TaskDialog({
    clientId,
    builds,
    task,
    newStatus = 'todo',
    canManage,
    onClose,
    onChanged,
}: TaskDialogProps) {
    const id = useId()
    const formId = `${id}-task`
    const people = useSWRPeople(canManage)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const form = useForm<SaveTaskInput>({
        resolver: zodResolver(SaveTaskSchema),
        defaultValues: toFormData(task, newStatus),
    })
    const {
        control,
        formState: { errors, isSubmitting, isDirty },
    } = form
    const personOptions: Option[] = (people.data ?? []).map((p) => ({ value: p.id, label: p.name }))
    // Someone assigned who no longer works on clients still shows, so saving doesn't drop them silently
    for (const assignee of task?.assignees ?? []) {
        if (!personOptions.some((o) => o.value === assignee.id)) {
            personOptions.push({ value: assignee.id, label: assignee.name })
        }
    }
    const buildOptions: Option[] = [
        { value: '', label: 'No build' },
        ...builds.map((b) => ({ value: b.id, label: `Build ${b.tag}` })),
    ]

    const onValid = async (input: SaveTaskInput) => {
        try {
            const saved = await apiSaveTask(clientId, task?.id ?? null, input)
            toastSuccess(task ? `${saved.code} saved.` : `${saved.code} added.`)
            onChanged()
            onClose()
        } catch (error) {
            toastError('The task couldn’t be saved.', error)
        }
    }

    const remove = async () => {
        if (!task) return
        setDeleting(true)
        try {
            await apiDeleteTask(clientId, task.id)
            toastSuccess(`${task.code} deleted.`)
            onChanged()
            onClose()
        } catch (error) {
            toastError('The task couldn’t be deleted.', error)
            setDeleting(false)
        }
    }

    const busy = isSubmitting || deleting

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={busy ? undefined : onClose} closable={!busy} width={820}>
            <FormProvider {...form}>
                <Form id={formId} onSubmit={form.handleSubmit(onValid)} noValidate>
                    <div className="mb-5 pr-8">
                        {task && <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{task.code}</p>}
                        <FormItem
                            label="Title"
                            htmlFor={`${id}-title`}
                            invalid={!!errors.title}
                            errorMessage={errors.title?.message}
                            className="mb-0"
                            labelClass="sr-only"
                        >
                            <Controller
                                name="title"
                                control={control}
                                render={({ field }) => (
                                    <Input
                                        id={`${id}-title`}
                                        maxLength={200}
                                        disabled={!canManage}
                                        placeholder="What needs doing?"
                                        className="border-transparent px-0 text-xl font-bold shadow-none focus:border-primary focus:px-3"
                                        {...field}
                                    />
                                )}
                            />
                        </FormItem>
                    </div>

                    <div className="space-y-4">
                        <Row label="Assigned to" htmlFor={`${id}-assignees`}>
                            <Controller
                                name="assigneeIds"
                                control={control}
                                render={({ field }) => (
                                    <Select<Option, true>
                                        inputId={`${id}-assignees`}
                                        isMulti
                                        isDisabled={!canManage}
                                        isLoading={people.isLoading}
                                        options={personOptions}
                                        placeholder="Nobody yet"
                                        value={personOptions.filter((o) => field.value.includes(o.value))}
                                        onChange={(options) => field.onChange(options.map((o) => o.value))}
                                        onBlur={field.onBlur}
                                    />
                                )}
                            />
                        </Row>
                        <Row label="Label" htmlFor={`${id}-kind`}>
                            <div className="grid gap-2 sm:grid-cols-2">
                                <Controller
                                    name="kind"
                                    control={control}
                                    render={({ field }) => (
                                        <Select
                                            inputId={`${id}-kind`}
                                            aria-label="Type"
                                            isDisabled={!canManage}
                                            options={KIND_OPTIONS}
                                            value={KIND_OPTIONS.find((o) => o.value === field.value)}
                                            onChange={(option) => option && field.onChange(option.value)}
                                            isSearchable={false}
                                        />
                                    )}
                                />
                                <Controller
                                    name="priority"
                                    control={control}
                                    render={({ field }) => (
                                        <Select
                                            aria-label="Priority"
                                            isDisabled={!canManage}
                                            options={PRIORITY_OPTIONS}
                                            value={PRIORITY_OPTIONS.find((o) => o.value === field.value)}
                                            onChange={(option) => option && field.onChange(option.value)}
                                            isSearchable={false}
                                        />
                                    )}
                                />
                            </div>
                        </Row>
                        <Row label="Status" htmlFor={`${id}-status`}>
                            <Controller
                                name="status"
                                control={control}
                                render={({ field }) => (
                                    <Select
                                        inputId={`${id}-status`}
                                        isDisabled={!canManage}
                                        options={STATUS_OPTIONS}
                                        value={STATUS_OPTIONS.find((o) => o.value === field.value)}
                                        onChange={(option) => option && field.onChange(option.value)}
                                        isSearchable={false}
                                    />
                                )}
                            />
                        </Row>
                        <Row label="Dates" htmlFor={`${id}-start`}>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {(['startsOn', 'dueOn'] as const).map((name) => (
                                    <div key={name}>
                                        <Controller
                                            name={name}
                                            control={control}
                                            render={({ field }) => (
                                                <Input
                                                    id={name === 'startsOn' ? `${id}-start` : `${id}-due`}
                                                    type="date"
                                                    aria-label={name === 'startsOn' ? 'Start date' : 'Due date'}
                                                    prefix={
                                                        <span className="text-xs text-gray-500">
                                                            {name === 'startsOn' ? 'Start' : 'Due'}
                                                        </span>
                                                    }
                                                    disabled={!canManage}
                                                    value={field.value ?? ''}
                                                    onChange={(e) => field.onChange(e.target.value || null)}
                                                    onBlur={field.onBlur}
                                                    invalid={!!errors[name]}
                                                />
                                            )}
                                        />
                                        {errors[name] && (
                                            <p className="mt-1 text-xs text-error">{errors[name]?.message}</p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </Row>
                        <Row label="Build" htmlFor={`${id}-build`}>
                            <div>
                                <Controller
                                    name="buildId"
                                    control={control}
                                    render={({ field }) => (
                                        <Select
                                            inputId={`${id}-build`}
                                            isDisabled={!canManage}
                                            options={buildOptions}
                                            value={
                                                buildOptions.find((o) => o.value === (field.value ?? '')) ??
                                                buildOptions[0]
                                            }
                                            onChange={(option) => field.onChange(option?.value || null)}
                                            isSearchable={false}
                                        />
                                    )}
                                />
                            </div>
                        </Row>
                        <MarkdownBodyEditor<SaveTaskInput>
                            name="details"
                            id={`${id}-details`}
                            label="Description"
                            placeholder="What, why, and how to know it's done…"
                        />
                    </div>
                </Form>
            </FormProvider>

            <div className="mt-2">
                {task ? (
                    <TaskComments clientId={clientId} taskId={task.id} canComment={canManage} onChanged={onChanged} />
                ) : (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        Add the task first, then open it again to comment.
                    </p>
                )}
            </div>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
                {task && canManage && (
                    <Button
                        type="button"
                        variant="plain"
                        icon={<DeleteIcon />}
                        className="text-error sm:mr-auto"
                        disabled={busy}
                        onClick={() => setConfirmDelete(true)}
                    >
                        Delete task
                    </Button>
                )}
                <Button type="button" onClick={onClose} disabled={busy}>
                    {canManage ? 'Cancel' : 'Close'}
                </Button>
                {canManage && (
                    <Button
                        type="submit"
                        form={formId}
                        variant="solid"
                        loading={isSubmitting}
                        disabled={deleting || (!!task && !isDirty)}
                    >
                        {task ? 'Save changes' : 'Add task'}
                    </Button>
                )}
            </div>

            <ConfirmDialog
                isOpen={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                type="danger"
                title={`Delete ${task?.code ?? 'this task'}?`}
                confirmText="Delete permanently"
                loading={deleting}
                onConfirm={() => void remove()}
            >
                The task and its comments are deleted for good. To keep a record instead, move it to Done.
            </ConfirmDialog>
        </Dialog>
    )
}
