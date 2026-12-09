'use client'

import { useEffect, useId, useState } from 'react'
import Link from 'next/link'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import Input from '@/components/ui/Input'
import Tabs from '@/components/ui/Tabs'
import { FormItem } from '@/components/ui/Form'
import Loading from '@/components/shared/Loading'
import CopyField from '@/components/admin/integrations/CopyField'
import ProductSwitcher from '@/components/instructions/ProductSwitcher'
import { saveText } from '@/components/library/diagram/downloadDiagram'
import { DownloadIcon } from '@/configs/icons.config'
import { agentApiBasePath, profilePath } from '@/configs/app.config'
import { useSWRMyApiKeys } from '@/services/integrations'
import { useProductsStore } from '@/stores/AppStores'
import { useClaudeCodeSetupStore } from '@/stores/ClaudeCodeSetupStore'
import {
    cleanWindowsPath,
    composeClaudeCodePrompts,
    composeClaudeMd,
    composeSetupScript,
    workFolderOf,
    type ClaudeCodeSetupInput,
} from '@/utils/claudeCodeSetup'
import type { Client } from '@/@types/clients/Client'

interface ClaudeCodeDialogProps {
    client: Pick<Client, 'id' | 'name' | 'slug' | 'productIds'>
    onClose: () => void
}

/** Whether this person has a Claude Code key, and where to make one */
function KeyStatus() {
    const { data: keys, isLoading, error } = useSWRMyApiKeys()
    const active = (keys ?? []).filter((key) => !key.revokedAt)

    if (isLoading) return <Loading loading message="Checking your keys…" />
    if (error && !keys) {
        return (
            <Alert type="warning" showIcon>
                Your keys couldn’t be checked. You need an active key from{' '}
                <Link href={profilePath} className="underline">
                    My profile
                </Link>{' '}
                to work with Claude Code.
            </Alert>
        )
    }
    if (active.length === 0) {
        return (
            <Alert type="warning" showIcon>
                You have no active Claude Code key. Create one on{' '}
                <Link href={profilePath} className="underline">
                    My profile
                </Link>
                , paste its setx lines into PowerShell, then open a new PowerShell window. Once per laptop.
            </Alert>
        )
    }
    return (
        <Alert type="success" showIcon>
            You have {active.length === 1 ? 'an active key' : `${active.length} active keys`} (
            {active.map((key) => key.name).join(', ')}). Each laptop needs its key’s setx lines once; the key is never
            shown here. Manage keys on{' '}
            <Link href={profilePath} className="underline">
                My profile
            </Link>
            .
        </Alert>
    )
}

/**
 * The client page's "Claude Code" panel (editors): everything a consultant pastes to work on this client with
 * Claude Code. The working folder setup and CLAUDE.md come from the client and product; the prompts follow
 * the build loop. Nothing here holds the API key.
 */
export default function ClaudeCodeDialog({ client, onClose }: ClaudeCodeDialogProps) {
    const ids = useId()
    const products = useProductsStore((s) => s.data)
    const [pickedProduct, setPickedProduct] = useState<string | null>(null)
    const [tab, setTab] = useState('setup')
    const kbFolders = useClaudeCodeSetupStore((s) => s.kbFolders)
    const workRoot = useClaudeCodeSetupStore((s) => s.workRoot)
    const setKbFolder = useClaudeCodeSetupStore((s) => s.setKbFolder)
    const setWorkRoot = useClaudeCodeSetupStore((s) => s.setWorkRoot)

    // The folders are remembered in this browser; load them once the panel is open
    useEffect(() => {
        void useClaudeCodeSetupStore.persist.rehydrate()
    }, [])

    const clientProducts = (products ?? []).filter((p) => client.productIds.includes(p.id))
    const product = clientProducts.find((p) => p.id === pickedProduct) ?? clientProducts[0]
    const kbFolder = product ? (kbFolders[product.code] ?? '') : ''

    const input: ClaudeCodeSetupInput | null = product
        ? {
              clientName: client.name,
              clientSlug: client.slug,
              productCode: product.code,
              productName: product.name,
              apiBase: `${window.location.origin}${agentApiBasePath}`,
              kbFolder,
              workRoot,
          }
        : null
    const ready = !!input && !!cleanWindowsPath(kbFolder) && !!cleanWindowsPath(workRoot)

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={onClose} width={860}>
            <h5 className="mb-1">Work on {client.name} with Claude Code</h5>
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
                Claude Code reads this client’s instructions, builds and decisions from the hub and files its work back
                here, as you. Set up once per laptop, then use the prompts in order.
            </p>

            {!products ? (
                <Loading loading message="Loading products…" />
            ) : !product || !input ? (
                <Alert type="info" showIcon>
                    This client has no products yet. Edit the client and add the product you deliver for them (for
                    example Acterys): the instructions and the knowledge base are per product.
                </Alert>
            ) : (
                <>
                    <ProductSwitcher products={clientProducts} value={product.id} onChange={setPickedProduct} />
                    <Tabs value={tab} onChange={setTab}>
                        <Tabs.TabList className="mb-4">
                            <Tabs.TabNav value="setup">Set up</Tabs.TabNav>
                            <Tabs.TabNav value="prompts">Prompts</Tabs.TabNav>
                        </Tabs.TabList>
                        <div className="max-h-[62vh] overflow-y-auto pr-1">
                            <Tabs.TabContent value="setup">
                                <h6 className="mb-2">1. Your key</h6>
                                <KeyStatus />

                                <h6 className="mt-6 mb-1">2. This client’s working folder</h6>
                                <p className="mb-3 text-sm text-gray-600 dark:text-gray-300">
                                    Once per laptop, and again whenever the knowledge base changes: the script copies
                                    the {product.name} knowledge base into the folder, writes its CLAUDE.md and opens it
                                    in VS Code. Paste it into PowerShell. The folders are remembered in this browser
                                    only.
                                </p>
                                <div className="grid gap-x-4 md:grid-cols-2">
                                    <FormItem
                                        label={`Your synced ${product.name} knowledge base`}
                                        htmlFor={`${ids}-kb`}
                                    >
                                        <Input
                                            id={`${ids}-kb`}
                                            value={kbFolder}
                                            onChange={(e) => setKbFolder(product.code, e.target.value)}
                                            placeholder="e.g. C:\Users\you\KINETIQ\Acterys knowledge base"
                                            autoComplete="off"
                                            spellCheck={false}
                                        />
                                    </FormItem>
                                    <FormItem label="Client working folders go in" htmlFor={`${ids}-work`}>
                                        <Input
                                            id={`${ids}-work`}
                                            value={workRoot}
                                            onChange={(e) => setWorkRoot(e.target.value)}
                                            autoComplete="off"
                                            spellCheck={false}
                                        />
                                    </FormItem>
                                </div>
                                {ready ? (
                                    <>
                                        <p className="mb-2 text-sm text-gray-600 dark:text-gray-300">
                                            This client’s folder: <code>{workFolderOf(workRoot, client.slug)}</code>
                                        </p>
                                        <CopyField
                                            value={composeSetupScript(input)}
                                            what="the setup script"
                                            multiline
                                        />
                                        <div className="mt-2 flex justify-end">
                                            <Button
                                                size="xs"
                                                icon={<DownloadIcon />}
                                                onClick={() =>
                                                    saveText(composeClaudeMd(input), 'CLAUDE.md', 'text/markdown')
                                                }
                                            >
                                                Download CLAUDE.md only
                                            </Button>
                                        </div>
                                    </>
                                ) : (
                                    <p className="text-sm text-gray-500">
                                        Type where the knowledge base is synced on your laptop to get the script.
                                    </p>
                                )}

                                <h6 className="mt-6 mb-1">3. Start</h6>
                                <p className="text-sm text-gray-600 dark:text-gray-300">
                                    In VS Code, open the Claude Code panel and use the prompts in the Prompts tab,
                                    starting with “Start a session”. Fill in the parts in angle brackets.
                                </p>
                            </Tabs.TabContent>
                            <Tabs.TabContent value="prompts">
                                <ol className="space-y-5">
                                    {composeClaudeCodePrompts(input).map((prompt, index) => (
                                        <li key={prompt.id}>
                                            <div className="font-semibold text-gray-900 dark:text-gray-100">
                                                {index + 1}. {prompt.title}
                                            </div>
                                            <div className="mb-2 text-xs text-gray-500 dark:text-gray-400">
                                                {prompt.when}
                                            </div>
                                            <CopyField
                                                value={prompt.text}
                                                what={`the “${prompt.title}” prompt`}
                                                multiline
                                            />
                                        </li>
                                    ))}
                                </ol>
                            </Tabs.TabContent>
                        </div>
                    </Tabs>
                </>
            )}

            <div className="mt-4 flex justify-end">
                <Button size="sm" onClick={onClose}>
                    Close
                </Button>
            </div>
        </Dialog>
    )
}
