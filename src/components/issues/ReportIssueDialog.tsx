'use client'

import { useId } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import { apiReportIssue, useSWRIssueClients } from '@/services/issues'
import classNames from '@/utils/classNames'
import {
    ISSUE_LABELS,
    ISSUE_PRIORITIES,
    issueLabelTagClass,
    issueLabelText,
    issuePriorityLabel,
    ReportIssueSchema,
    type ClientIssue,
    type ReportIssueInput,
} from '@/@types/issues/ClientIssue'

interface ReportIssueDialogProps {
    /** Report for this client (the client page); otherwise the person picks one of theirs */
    clientId?: string
    onClose: () => void
    onReported: (issue: ClientIssue) => void
    /** Shows the success toast (default: says where the issue now is) */
    notifyReported?: (issue: ClientIssue) => void
}

/** Reporting logs the issue; nobody is notified, so the toast says where the team will find it */
const toastWhereItIs = (issue: ClientIssue) =>
    toastSuccess(
        `${issue.code} logged. The team will see it on ${issue.clientName ? `${issue.clientName}’s` : 'the client’s'} issue list.`,
    )

const PRIORITY_OPTIONS = ISSUE_PRIORITIES.map((p) => ({ value: p, label: issuePriorityLabel[p] }))

/** Report an issue: which client, what's wrong, labels and how urgent it is */
export default function ReportIssueDialog({
    clientId,
    onClose,
    onReported,
    notifyReported = toastWhereItIs,
}: ReportIssueDialogProps) {
    const id = useId()
    const formId = `${id}-report`
    const clients = useSWRIssueClients()
    const options = (clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))
    const onlyClient = clientId ?? (clients.data?.length === 1 ? clients.data[0].id : '')
    const form = useForm<ReportIssueInput>({
        resolver: zodResolver(ReportIssueSchema),
        values: { clientId: onlyClient, title: '', description: '', labels: [], priority: 'normal' },
        resetOptions: { keepDirtyValues: true },
    })
    const {
        control,
        formState: { errors, isSubmitting },
    } = form

    const onValid = async (input: ReportIssueInput) => {
        try {
            const issue = await apiReportIssue(input)
            notifyReported(issue)
            onReported(issue)
        } catch (error) {
            toastError('The issue couldn’t be reported.', error)
        }
    }

    return (
        <ConfirmDialog
            isOpen
            onClose={onClose}
            type="info"
            title="Report an issue"
            confirmText="Report issue"
            confirmForm={formId}
            loading={isSubmitting}
            width={640}
        >
            <FormProvider {...form}>
                <Form id={formId} onSubmit={form.handleSubmit(onValid)} noValidate>
                    {!clientId && (clients.data?.length ?? 0) !== 1 && (
                        <FormItem
                            label="Client"
                            htmlFor={`${id}-client`}
                            invalid={!!errors.clientId}
                            errorMessage={
                                clients.data?.length === 0
                                    ? 'You aren’t assigned to a client yet. Ask your contact to add you.'
                                    : errors.clientId?.message
                            }
                        >
                            <Controller
                                name="clientId"
                                control={control}
                                render={({ field }) => (
                                    <Select
                                        inputId={`${id}-client`}
                                        isLoading={clients.isLoading}
                                        options={options}
                                        placeholder="Pick the client"
                                        value={options.find((o) => o.value === field.value) ?? null}
                                        onChange={(option) => field.onChange(option?.value ?? '')}
                                    />
                                )}
                            />
                        </FormItem>
                    )}
                    <FormItem
                        label="What’s wrong?"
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
                                    placeholder="For example: the sales report shows last month’s numbers"
                                    autoFocus
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                    <FormItem
                        label="Details"
                        htmlFor={`${id}-description`}
                        extra={<span className="text-xs text-gray-500">Optional</span>}
                        invalid={!!errors.description}
                        errorMessage={errors.description?.message}
                    >
                        <Controller
                            name="description"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id={`${id}-description`}
                                    textArea
                                    rows={6}
                                    maxLength={20000}
                                    placeholder={
                                        'What did you do, what did you expect, and what happened instead?\nWhich report, page or user? Since when?\nNever include passwords. Screenshots can be attached once it’s reported.'
                                    }
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                    <FormItem label="Labels" extra={<span className="text-xs text-gray-500">Pick any that fit</span>}>
                        <Controller
                            name="labels"
                            control={control}
                            render={({ field }) => (
                                <div role="group" aria-label="Labels" className="flex flex-wrap gap-2">
                                    {ISSUE_LABELS.map((label) => {
                                        const on = field.value.includes(label)
                                        return (
                                            <button
                                                key={label}
                                                type="button"
                                                aria-pressed={on}
                                                onClick={() =>
                                                    field.onChange(
                                                        on
                                                            ? field.value.filter((l) => l !== label)
                                                            : [...field.value, label],
                                                    )
                                                }
                                                className={classNames(
                                                    'rounded-lg border px-2.5 py-1 text-xs font-semibold transition',
                                                    on
                                                        ? classNames(
                                                              issueLabelTagClass[label],
                                                              'ring-2 ring-current/30',
                                                          )
                                                        : 'border-gray-200 text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:text-gray-300',
                                                )}
                                            >
                                                {issueLabelText[label]}
                                            </button>
                                        )
                                    })}
                                </div>
                            )}
                        />
                    </FormItem>
                    <FormItem label="Priority" htmlFor={`${id}-priority`} className="mb-0">
                        <Controller
                            name="priority"
                            control={control}
                            render={({ field }) => (
                                <div className="max-w-xs">
                                    <Select
                                        inputId={`${id}-priority`}
                                        options={PRIORITY_OPTIONS}
                                        value={PRIORITY_OPTIONS.find((o) => o.value === field.value)}
                                        onChange={(option) => option && field.onChange(option.value)}
                                        isSearchable={false}
                                    />
                                </div>
                            )}
                        />
                    </FormItem>
                </Form>
            </FormProvider>
        </ConfirmDialog>
    )
}
