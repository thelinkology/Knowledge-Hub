'use client'

import { useId } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import { apiSaveDecision } from '@/services/decisions'
import {
    DECISION_STATUSES,
    SaveDecisionSchema,
    decisionStatusLabel,
    type ClientDecision,
    type SaveDecisionInput,
} from '@/@types/decisions/Decision'
import type { ClientBuild } from '@/@types/clientFiles/ClientWorkspace'
import type { Option } from '@/@types/common'

interface DecisionDialogProps {
    clientId: string
    builds: ClientBuild[]
    /** null = a new decision (it takes the next number) */
    decision: ClientDecision | null
    onClose: () => void
    onSaved: () => void
}

const STATUS_OPTIONS = DECISION_STATUSES.map((s) => ({ value: s, label: decisionStatusLabel[s] }))

const toFormData = (d: ClientDecision | null): SaveDecisionInput => ({
    title: d?.title ?? '',
    details: d?.details ?? '',
    decidedBy: d?.decidedBy ?? '',
    decidedOn: d?.decidedOn ?? null,
    source: d?.source ?? '',
    status: d?.status ?? 'agreed',
    buildId: d?.buildId ?? null,
    expectedVersion: d?.version ?? null,
})

/** Adds a decision to the log, or saves a change to one as a new version */
export default function DecisionDialog({ clientId, builds, decision, onClose, onSaved }: DecisionDialogProps) {
    const id = useId()
    const formId = `${id}-decision`
    const form = useForm<SaveDecisionInput>({
        resolver: zodResolver(SaveDecisionSchema),
        defaultValues: toFormData(decision),
    })
    const {
        control,
        formState: { errors, isSubmitting },
    } = form
    const buildOptions: Option[] = [
        { value: '', label: 'No build' },
        ...builds.map((b) => ({ value: b.id, label: `Build ${b.tag}` })),
    ]

    const onValid = async (input: SaveDecisionInput) => {
        try {
            const saved = await apiSaveDecision(clientId, decision?.id ?? null, input)
            toastSuccess(decision ? `${saved.code} saved as version ${saved.version}.` : `${saved.code} added.`)
            onSaved()
            onClose()
        } catch (error) {
            toastError('The decision couldn’t be saved.', error)
        }
    }

    return (
        <ConfirmDialog
            isOpen
            onClose={onClose}
            type="info"
            title={decision ? `${decision.code}: edit decision` : 'Add a decision'}
            confirmText={decision ? 'Save' : 'Add decision'}
            confirmForm={formId}
            loading={isSubmitting}
            width={760}
        >
            <FormProvider {...form}>
                <Form id={formId} onSubmit={form.handleSubmit(onValid)} noValidate>
                    <FormItem
                        label="Decision"
                        htmlFor={`${id}-title`}
                        asterisk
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
                                    placeholder="e.g. Three approval levels, Business Unit as the approval unit"
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                    <div className="grid gap-x-4 md:grid-cols-3">
                        <FormItem label="Status" htmlFor={`${id}-status`}>
                            <Controller
                                name="status"
                                control={control}
                                render={({ field }) => (
                                    <Select
                                        inputId={`${id}-status`}
                                        options={STATUS_OPTIONS}
                                        value={STATUS_OPTIONS.find((o) => o.value === field.value)}
                                        onChange={(option) => option && field.onChange(option.value)}
                                        isSearchable={false}
                                    />
                                )}
                            />
                        </FormItem>
                        <FormItem
                            label="Date"
                            htmlFor={`${id}-date`}
                            invalid={!!errors.decidedOn}
                            errorMessage={errors.decidedOn?.message}
                        >
                            <Controller
                                name="decidedOn"
                                control={control}
                                render={({ field }) => (
                                    <Input
                                        id={`${id}-date`}
                                        type="date"
                                        value={field.value ?? ''}
                                        onChange={(e) => field.onChange(e.target.value || null)}
                                        onBlur={field.onBlur}
                                    />
                                )}
                            />
                        </FormItem>
                        <FormItem label="Build" htmlFor={`${id}-build`}>
                            <Controller
                                name="buildId"
                                control={control}
                                render={({ field }) => (
                                    <Select
                                        inputId={`${id}-build`}
                                        options={buildOptions}
                                        value={
                                            buildOptions.find((o) => o.value === (field.value ?? '')) ?? buildOptions[0]
                                        }
                                        onChange={(option) => field.onChange(option?.value || null)}
                                        isSearchable={false}
                                    />
                                )}
                            />
                        </FormItem>
                    </div>
                    <div className="grid gap-x-4 md:grid-cols-2">
                        <FormItem
                            label="Who decided"
                            htmlFor={`${id}-who`}
                            invalid={!!errors.decidedBy}
                            errorMessage={errors.decidedBy?.message}
                        >
                            <Controller
                                name="decidedBy"
                                control={control}
                                render={({ field }) => (
                                    <Input
                                        id={`${id}-who`}
                                        maxLength={200}
                                        placeholder="e.g. Client FP&A lead, KINETIQ consultant"
                                        {...field}
                                    />
                                )}
                            />
                        </FormItem>
                        <FormItem
                            label="Source"
                            htmlFor={`${id}-source`}
                            invalid={!!errors.source}
                            errorMessage={errors.source?.message}
                        >
                            <Controller
                                name="source"
                                control={control}
                                render={({ field }) => (
                                    <Input
                                        id={`${id}-source`}
                                        maxLength={300}
                                        placeholder="e.g. Review call 3 Dec, change list C2"
                                        {...field}
                                    />
                                )}
                            />
                        </FormItem>
                    </div>
                    <FormItem
                        label="Details (Markdown, optional)"
                        htmlFor={`${id}-details`}
                        invalid={!!errors.details}
                        errorMessage={errors.details?.message}
                    >
                        <Controller
                            name="details"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id={`${id}-details`}
                                    textArea
                                    rows={5}
                                    maxLength={20000}
                                    placeholder="Context, options considered, what it replaces"
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                    {decision && (
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            Saving keeps version {decision.version} in the history, so it can be restored.
                        </p>
                    )}
                </Form>
            </FormProvider>
        </ConfirmDialog>
    )
}
