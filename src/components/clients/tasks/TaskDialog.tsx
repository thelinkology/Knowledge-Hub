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
import TaskSubtasks from '@/components/clients/tasks/TaskSubtasks'
import { DeleteIcon, SubArticleIcon } from '@/configs/icons.config'
import { useSWRPeople } from '@/services/clients'
import { apiDeleteTask, apiSaveTask } from '@/services/tasks'
import { taskInput } from '@/utils/taskBoard'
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
    /** The main task this is (or will be) a subtask of; null = a main task */
    parent?: ClientTask | null
    /** The main task's subtasks */
    subtasks?: ClientTask[]
    canManage: boolean
    /** Opens another task instead: one of the subtasks, or the main task */
    onOpenTask: (task: ClientTask) => void
    onClose: () => void
    /** After a save, delete or comment: reload the board */
    onChanged: () => void
}

const STATUS_OPTIONS = TASK_STATUSES.map((s) => ({ value: s, label: taskStatusLabel[s] }))
const KIND_OPTIONS = TASK_KINDS.map((k) => ({ value: k, label: taskKindLabel[k] }))
const PRIORITY_OPTIONS = TASK_PRIORITIES.map((p) => ({ value: p, label: taskPriorityLabel[p] }))

/** A new subtask starts with its main task's build */
const newTask = (status: TaskStatus, parent: ClientTask | null): SaveTaskInput => ({
    title: '',
    details: '',
    status,
    kind: 'task',
    priority: 'normal',
    startsOn: null,
    dueOn: null,
    buildId: parent?.buildId ?? null,
    assigneeIds: [],
    parentId: parent?.id ?? null,
})

/** One labelled row of the dialog: the label on the left, the field on the right (stacked on phones) */
function Row({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
    return (
        <div className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[140px_1fr]">
            <label htmlFor={htmlFor} className="form-label">
                {label}
            </label>
            <div className="min-w-0">{children}</div>
        </div>
    )
}

/**
 * A task card opened: its fields (assignees, labels, status, due date, build, description) and, once saved, its
 * subtasks (a main task's) and comment thread. New tasks get a number when they're added.
 */
export default function TaskDialog({
    clientId,
    builds,
    task,
    newStatus = 'todo',
    parent = null,
    subtasks = [],
    canManage,
    onOpenTask,
    onClose,
    onChanged,
}: TaskDialogProps) {
    const id = useId()
    const formId = `${id}-task`
    const people = useSWRPeople(canManage)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)
    /** The task to open once unsaved changes here are given up */
    const [leavingFor, setLeavingFor] = useState<ClientTask | null>(null)
    const form = useForm<SaveTaskInput>({
        resolver: zodResolver(SaveTaskSchema),
        defaultValues: task ? taskInput(task) : newTask(newStatus, parent),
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
    const what = parent ? 'subtask' : 'task'
    const openTask = (next: ClientTask) => (isDirty ? setLeavingFor(next) : onOpenTask(next))

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={busy ? undefined : onClose} closable={!busy} width={820}>
            <FormProvider {...form}>
                <Form id={formId} onSubmit={form.handleSubmit(onValid)} noValidate>
                    <div className="mb-5 pr-8">
                        {(task || parent) && (
                            <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
                                {task?.code ?? 'New subtask'}
                                {parent && (
                                    <>
                                        <SubArticleIcon aria-hidden className="shrink-0 -scale-x-100" />
                                        <span className="shrink-0">Subtask of</span>
                                        <button
                                            type="button"
                                            className="truncate text-primary hover:underline"
                                            onClick={() => openTask(parent)}
                                        >
                                            {parent.code} {parent.title}
                                        </button>
                                    </>
                                )}
                            </p>
                        )}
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
                                        // Reads as the dialog's heading until it is pointed at or edited
                                        className="-mx-3 w-[calc(100%+1.5rem)] border-transparent bg-transparent text-xl font-semibold hover:bg-gray-100 dark:border-transparent dark:bg-transparent dark:hover:bg-gray-700"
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

            {task && !parent && (
                <TaskSubtasks
                    clientId={clientId}
                    task={task}
                    subtasks={subtasks}
                    canManage={canManage}
                    onOpen={openTask}
                    onChanged={onChanged}
                />
            )}

            <div className={task && !parent ? 'mt-6' : 'mt-2'}>
                {task ? (
                    <TaskComments clientId={clientId} taskId={task.id} canComment={canManage} onChanged={onChanged} />
                ) : (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        {parent
                            ? 'Add the subtask first, then open it again to comment.'
                            : 'Add the task first, then open it again to add subtasks and comment.'}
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
                        Delete {what}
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
                        disabled={deleting || (!!task && !isDirty)}
                    >
                        {task ? 'Save changes' : `Add ${what}`}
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
                {subtasks.length > 0
                    ? `The task, its comments and its ${subtasks.length === 1 ? 'subtask' : `${subtasks.length} subtasks`} are deleted for good.`
                    : `The ${what} and its comments are deleted for good.`}{' '}
                To keep a record instead, move it to Done.
            </ConfirmDialog>
            <ConfirmDialog
                isOpen={!!leavingFor}
                onClose={() => setLeavingFor(null)}
                type="warning"
                title="Leave without saving?"
                confirmText={`Open ${leavingFor?.code ?? 'it'}`}
                cancelText="Keep editing"
                onConfirm={() => leavingFor && onOpenTask(leavingFor)}
            >
                Your changes to this {what} haven’t been saved and will be lost.
            </ConfirmDialog>
        </Dialog>
    )
}
