'use client'

import { useId, useState } from 'react'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import { apiCreateBuild, apiUpdateBuild } from '@/services/clientFiles'
import { useProductsStore } from '@/stores/AppStores'
import { BUILD_TAG_PATTERN, nextBuildTag } from '@/utils/clientFiles'
import {
    BUILD_STATUSES,
    buildStatusLabel,
    type BuildStatus,
    type ClientBuild,
} from '@/@types/clientFiles/ClientWorkspace'
import type { Option } from '@/@types/common'

interface BuildDialogProps {
    clientId: string
    clientProductIds: string[]
    builds: ClientBuild[]
    /** null = a new build */
    build: ClientBuild | null
    onClose: () => void
    onSaved: () => void
}

const STATUS_HELP: Record<BuildStatus, string> = {
    in_progress: 'Files can be added, replaced, restored and deleted.',
    delivered: 'Sent to the client. Its files are frozen: changes go in the next build.',
    superseded: 'Replaced by a later build. Its files are frozen.',
}

const STATUS_OPTIONS = BUILD_STATUSES.map((s) => ({ value: s, label: buildStatusLabel[s] }))

/** Starts a numbered build (v01, v02 …), or changes a build's summary and status */
export default function BuildDialog({ clientId, clientProductIds, builds, build, onClose, onSaved }: BuildDialogProps) {
    const id = useId()
    const products = useProductsStore((s) => s.data)
    const suggested = nextBuildTag(builds.map((b) => b.tag))
    const productOptions: Option[] = [
        { value: '', label: 'No product' },
        ...(products ?? []).filter((p) => clientProductIds.includes(p.id)).map((p) => ({ value: p.id, label: p.name })),
    ]
    const [tag, setTag] = useState('')
    const [productId, setProductId] = useState(productOptions[1]?.value ?? '')
    const [summary, setSummary] = useState(build?.summary ?? '')
    const [status, setStatus] = useState<BuildStatus>(build?.status ?? 'in_progress')
    const [saving, setSaving] = useState(false)
    const tagInvalid = !!tag && !BUILD_TAG_PATTERN.test(tag.trim())

    const save = async () => {
        setSaving(true)
        try {
            if (build) {
                await apiUpdateBuild(clientId, build.id, { summary, status })
                toastSuccess(`Build ${build.tag} saved.`)
            } else {
                const created = await apiCreateBuild(clientId, {
                    tag: tag.trim(),
                    productId: productId || null,
                    summary,
                })
                toastSuccess(`Build ${created.tag} started.`)
            }
            onSaved()
            onClose()
        } catch (error) {
            toastError(build ? 'The build couldn’t be saved.' : 'The build couldn’t be started.', error)
        } finally {
            setSaving(false)
        }
    }

    return (
        <ConfirmDialog
            isOpen
            onClose={onClose}
            type={build && status !== 'in_progress' && build.status === 'in_progress' ? 'warning' : 'info'}
            title={build ? `Build ${build.tag}` : 'New build'}
            confirmText={build ? 'Save' : 'Start build'}
            onConfirm={() => void save()}
            confirmButtonProps={{ disabled: tagInvalid }}
            loading={saving}
            width={620}
        >
            {!build && (
                <div className="grid gap-x-4 md:grid-cols-2">
                    <FormItem
                        label="Build tag"
                        htmlFor={`${id}-tag`}
                        invalid={tagInvalid}
                        errorMessage="v and 2 or 3 digits, like v01"
                    >
                        <Input
                            id={`${id}-tag`}
                            value={tag}
                            onChange={(e) => setTag(e.target.value)}
                            placeholder={suggested}
                            maxLength={4}
                        />
                    </FormItem>
                    <FormItem label="Product" htmlFor={`${id}-product`}>
                        <Select
                            inputId={`${id}-product`}
                            options={productOptions}
                            value={productOptions.find((o) => o.value === productId) ?? productOptions[0]}
                            onChange={(option) => setProductId(option?.value ?? '')}
                            isSearchable={false}
                        />
                    </FormItem>
                </div>
            )}
            <FormItem label="Summary" htmlFor={`${id}-summary`}>
                <Input
                    id={`${id}-summary`}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    maxLength={500}
                    placeholder="e.g. GL planning v2 slice 1: dimensions, cube, security"
                />
            </FormItem>
            {build && (
                <FormItem label="Status" htmlFor={`${id}-status`}>
                    <Select
                        inputId={`${id}-status`}
                        options={STATUS_OPTIONS}
                        value={STATUS_OPTIONS.find((o) => o.value === status)}
                        onChange={(option) => option && setStatus(option.value as BuildStatus)}
                        isSearchable={false}
                    />
                    <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{STATUS_HELP[status]}</p>
                </FormItem>
            )}
            {!build && (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                    Empty tag = {suggested}. A build holds scripts/, pbip/, docs/, tests/ and its BUILD_MANIFEST.md.
                </p>
            )}
        </ConfirmDialog>
    )
}
