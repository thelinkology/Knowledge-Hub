'use client'

import { useCallback, useEffect, useState } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import MarkdownBodyEditor from '@/components/shared/editor/MarkdownBodyEditor'
import MarkdownContent from '@/components/shared/MarkdownContent'
import VersionHistoryDialog from '@/components/shared/VersionHistoryDialog'
import { HistoryIcon, SaveIcon } from '@/configs/icons.config'
import {
    apiRestoreInstructionsRevision,
    apiSaveInstructions,
    useSWRInstructionsRevisions,
} from '@/services/instructions'
import { formatDateTime } from '@/utils/dates'
import useUnsavedChangesGuard from '@/utils/hooks/useUnsavedChangesGuard'
import {
    SaveInstructionsSchema,
    type AgentInstructions,
    type SaveInstructionsInput,
} from '@/@types/instructions/AgentInstructions'

interface InstructionsEditorProps {
    /** The saved layer (version 0 = nothing saved yet) */
    instructions: AgentInstructions
    canEdit: boolean
    label: string
    hint?: string
    /** After a save or a restore */
    onSaved: (saved: AgentInstructions) => void
}

const toFormData = (i: AgentInstructions): SaveInstructionsInput => ({
    productId: i.productId,
    clientId: i.clientId,
    body: i.body,
    note: '',
    expectedVersion: i.version,
})

/**
 * Edits one layer of agent instructions (general or a client's). Every save is a numbered version with an
 * optional note; the history shows every version and restores any of them as a new version.
 * Remount it (key) when the layer changes.
 */
export default function InstructionsEditor({ instructions, canEdit, label, hint, onSaved }: InstructionsEditorProps) {
    const formId = `instructions-${instructions.clientId ?? 'general'}-${instructions.productId}`
    const [historyOpen, setHistoryOpen] = useState(false)
    const revisions = useSWRInstructionsRevisions(historyOpen ? instructions.id : null)

    const form = useForm<SaveInstructionsInput>({
        resolver: zodResolver(SaveInstructionsSchema),
        defaultValues: toFormData(instructions),
    })
    const {
        control,
        formState: { errors, isDirty, isSubmitting },
    } = form

    const applySaved = useCallback(
        (saved: AgentInstructions) => {
            form.reset(toFormData(saved))
            onSaved(saved)
        },
        [form, onSaved],
    )

    const save = useCallback(
        async (values: SaveInstructionsInput) => {
            try {
                const saved = await apiSaveInstructions(values)
                applySaved(saved)
                toastSuccess(`Saved as version ${saved.version}.`, { duration: 3000 })
            } catch (error) {
                toastError('The instructions couldn’t be saved.', error)
            }
        },
        [applySaved],
    )

    // Ctrl/Cmd+S saves
    useEffect(() => {
        if (!canEdit) return
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault()
                void form.handleSubmit(save)()
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [canEdit, form, save])

    const guard = useUnsavedChangesGuard(() => form.formState.isDirty)

    const status =
        instructions.version === 0
            ? 'Not saved yet'
            : `Version ${instructions.version} · saved ${formatDateTime(instructions.updatedAt)}${instructions.updatedByName ? ` by ${instructions.updatedByName}` : ''}`

    return (
        <FormProvider {...form}>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                <span aria-live="polite">
                    {isDirty ? <span className="font-semibold text-warning">Unsaved changes</span> : status}
                </span>
                <span className="ml-auto flex gap-2">
                    {instructions.id && (
                        <Button size="sm" icon={<HistoryIcon />} onClick={() => setHistoryOpen(true)}>
                            History
                        </Button>
                    )}
                    {canEdit && (
                        <Button
                            size="sm"
                            variant="solid"
                            type="submit"
                            form={formId}
                            icon={<SaveIcon />}
                            loading={isSubmitting}
                            disabled={!isDirty}
                        >
                            Save
                        </Button>
                    )}
                </span>
            </div>
            {canEdit ? (
                <Form id={formId} onSubmit={form.handleSubmit(save)} noValidate>
                    <MarkdownBodyEditor<SaveInstructionsInput>
                        name="body"
                        id={`${formId}-body`}
                        label={label}
                        hint={hint}
                        initialMode="write"
                    />
                    <FormItem
                        label="What changed (optional)"
                        htmlFor={`${formId}-note`}
                        invalid={!!errors.note}
                        errorMessage={errors.note?.message}
                    >
                        <Controller
                            name="note"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id={`${formId}-note`}
                                    maxLength={300}
                                    placeholder="e.g. Version 1.5: SharePoint knowledge base location"
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                </Form>
            ) : instructions.body ? (
                <MarkdownContent>{instructions.body}</MarkdownContent>
            ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">No instructions yet.</p>
            )}

            <VersionHistoryDialog
                isOpen={historyOpen}
                onClose={() => setHistoryOpen(false)}
                versions={revisions.data}
                loading={revisions.isLoading}
                error={revisions.error}
                onRetry={() => void revisions.mutate()}
                currentVersion={instructions.version}
                describe={(r) => r.note}
                renderVersion={(r) => <MarkdownContent>{r.body || '_Empty_'}</MarkdownContent>}
                onRestore={
                    canEdit && instructions.id
                        ? async (r) => {
                              applySaved(await apiRestoreInstructionsRevision(instructions.id!, r.id))
                              void revisions.mutate()
                          }
                        : undefined
                }
                restoreBlockedReason={isDirty ? 'Save or discard your changes to restore.' : undefined}
            />
            <ConfirmDialog
                isOpen={!!guard.pendingHref}
                onClose={guard.stay}
                type="warning"
                title="Leave without saving?"
                confirmText="Leave"
                cancelText="Stay and save"
                onConfirm={guard.leave}
            >
                You have unsaved changes to the instructions. If you leave now, they’ll be lost.
            </ConfirmDialog>
        </FormProvider>
    )
}
