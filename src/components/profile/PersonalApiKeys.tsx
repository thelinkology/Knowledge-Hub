'use client'

import { useState } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Tag from '@/components/ui/Tag'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import CopyField from '@/components/admin/integrations/CopyField'
import { AddIcon, RevokeKeyIcon } from '@/configs/icons.config'
import { agentApiBasePath } from '@/configs/app.config'
import { apiCreateMyApiKey, apiRevokeMyApiKey, useSWRMyApiKeys } from '@/services/integrations'
import { formatDate, fromNow } from '@/utils/dates'
import {
    CreatePersonalApiKeySchema,
    MAX_PERSONAL_API_KEYS,
    type ApiKey,
    type CreatedApiKey,
    type CreatePersonalApiKeyInput,
} from '@/@types/integrations/ApiKey'

const FORM_ID = 'personal-api-key-form'

/** How to point Claude Code at the hub with the new key */
const setupSnippet = (secret: string) => {
    const base = `${typeof window === 'undefined' ? '' : window.location.origin}${agentApiBasePath}`
    return [
        `# Keep the key out of project files: save it as an environment variable, then restart VS Code / Claude Code.`,
        ``,
        `# Windows (PowerShell or Command Prompt)`,
        `setx KH_API_KEY "${secret}"`,
        `setx KH_API "${base}"`,
        ``,
        `# macOS / Linux (add to ~/.zshrc or ~/.bashrc)`,
        `export KH_API_KEY="${secret}"`,
        `export KH_API="${base}"`,
        ``,
        `# Then ask Claude Code to start from the client's context:`,
        `#   GET $KH_API/clients/<client-slug>/context?product=acterys  (header x-api-key: $KH_API_KEY)`,
    ].join('\n')
}

function CreateKeyDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
    const [created, setCreated] = useState<CreatedApiKey | null>(null)
    const form = useForm<CreatePersonalApiKeyInput>({
        resolver: zodResolver(CreatePersonalApiKeySchema),
        defaultValues: { name: '' },
    })
    const {
        control,
        formState: { errors, isSubmitting },
    } = form

    const onValid = async (input: CreatePersonalApiKeyInput) => {
        try {
            setCreated(await apiCreateMyApiKey(input))
            onCreated()
        } catch (error) {
            toastError('The key couldn’t be created.', error)
        }
    }

    if (created) {
        return (
            <ConfirmDialog
                isOpen
                onClose={onClose}
                type="success"
                title="Copy your key now"
                confirmText="I’ve copied it"
                onConfirm={onClose}
                width={640}
            >
                <Alert type="warning" showIcon className="mb-3">
                    This is the only time the key is shown. It acts as you: treat it like your password, and never put
                    it in a project file, chat or the knowledge base.
                </Alert>
                <div className="form-label mb-1">Your key</div>
                <CopyField value={created.secret} what="your API key" className="mb-4" />
                <div className="form-label mb-1">Set up Claude Code</div>
                <CopyField value={setupSnippet(created.secret)} what="the setup commands" multiline />
            </ConfirmDialog>
        )
    }

    return (
        <ConfirmDialog
            isOpen
            onClose={onClose}
            type="info"
            title="Create a Claude Code key"
            confirmText="Create key"
            confirmForm={FORM_ID}
            loading={isSubmitting}
            width={520}
        >
            <FormProvider {...form}>
                <Form id={FORM_ID} onSubmit={form.handleSubmit(onValid)} noValidate>
                    <FormItem
                        label="Name"
                        htmlFor="personal-key-name"
                        asterisk
                        invalid={!!errors.name}
                        errorMessage={errors.name?.message}
                    >
                        <Controller
                            name="name"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id="personal-key-name"
                                    maxLength={80}
                                    autoFocus
                                    autoComplete="off"
                                    placeholder="e.g. Claude Code – work laptop"
                                    invalid={!!errors.name}
                                    {...field}
                                />
                            )}
                        />
                    </FormItem>
                    <p className="text-xs text-gray-500">
                        One key per device makes it easy to revoke just the one you lose. You can have{' '}
                        {MAX_PERSONAL_API_KEYS} active keys.
                    </p>
                </Form>
            </FormProvider>
        </ConfirmDialog>
    )
}

function KeyRow({ apiKey, onRevoke }: { apiKey: ApiKey; onRevoke: (apiKey: ApiKey) => void }) {
    return (
        <li className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
                <div className="font-semibold text-gray-900 dark:text-gray-100">{apiKey.name}</div>
                <div className="text-xs text-gray-500">
                    <code>{apiKey.prefix}…</code> · made {formatDate(apiKey.createdAt)} ·{' '}
                    {apiKey.lastUsedAt ? `last used ${fromNow(apiKey.lastUsedAt)}` : 'never used'}
                </div>
            </div>
            {apiKey.revokedAt ? (
                <Tag className="border-transparent bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300">
                    Revoked
                </Tag>
            ) : (
                <Button size="xs" icon={<RevokeKeyIcon />} onClick={() => onRevoke(apiKey)}>
                    Revoke
                </Button>
            )}
        </li>
    )
}

/**
 * Editors and administrators: personal API keys for Claude Code. A key acts as you on client workspaces
 * (instructions, builds, files, decisions) through /api/v1/clients/{client}/…; it's shown once.
 */
export default function PersonalApiKeys() {
    const { data: keys, error, isLoading, mutate } = useSWRMyApiKeys()
    const [creating, setCreating] = useState(false)
    const [revoking, setRevoking] = useState<ApiKey | null>(null)
    const [busy, setBusy] = useState(false)

    const revoke = async () => {
        if (!revoking) return
        setBusy(true)
        try {
            await apiRevokeMyApiKey(revoking.id)
            toastSuccess(`“${revoking.name}” was revoked.`)
            await mutate()
            setRevoking(null)
        } catch (err) {
            toastError('The key couldn’t be revoked.', err)
        } finally {
            setBusy(false)
        }
    }

    return (
        <section aria-labelledby="claude-code-keys-title">
            <div className="mb-3 flex items-center justify-between gap-3">
                <h5 id="claude-code-keys-title" className="m-0">
                    Claude Code keys
                </h5>
                <Button size="sm" variant="solid" icon={<AddIcon />} onClick={() => setCreating(true)}>
                    Create key
                </Button>
            </div>
            <p className="mb-2 text-sm text-gray-600 dark:text-gray-300">
                A personal key lets Claude Code work in client workspaces as you: read the instructions and decision
                log, start builds, upload files and record decisions. The same checks as the web pages apply (no
                secrets, no PBIP cache, browser traces only in sync/), and everything it does is recorded under your
                name.
            </p>
            {error && !keys ? (
                <ErrorState message="Your keys couldn’t be loaded." onRetry={() => void mutate()} />
            ) : (
                <Loading loading={isLoading} message="Loading your keys…">
                    {keys?.length ? (
                        <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                            {keys.map((apiKey) => (
                                <KeyRow key={apiKey.id} apiKey={apiKey} onRevoke={setRevoking} />
                            ))}
                        </ul>
                    ) : (
                        <p className="text-sm text-gray-500">You have no keys yet.</p>
                    )}
                </Loading>
            )}

            {creating && <CreateKeyDialog onClose={() => setCreating(false)} onCreated={() => void mutate()} />}
            <ConfirmDialog
                isOpen={!!revoking}
                onClose={() => setRevoking(null)}
                type="danger"
                title={`Revoke “${revoking?.name ?? 'this key'}”?`}
                confirmText="Revoke key"
                onConfirm={() => void revoke()}
                loading={busy}
            >
                <p>Claude Code using this key is refused from its next request. This can’t be undone.</p>
            </ConfirmDialog>
        </section>
    )
}
