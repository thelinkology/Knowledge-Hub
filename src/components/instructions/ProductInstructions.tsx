'use client'

import Link from 'next/link'
import Card from '@/components/ui/Card'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import MarkdownContent from '@/components/shared/MarkdownContent'
import InstructionsEditor from './InstructionsEditor'
import { adminInstructionsPath } from '@/configs/app.config'
import { useSWRInstructions } from '@/services/instructions'
import { formatDateTime } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import type { AgentInstructions } from '@/@types/instructions/AgentInstructions'

interface ProductInstructionsProps {
    productId: string
    productName: string
    /** A client's additional instructions (the general ones shown above them, read-only); omit for the general layer */
    client?: { id: string; name: string }
}

/**
 * The instructions agents (Copilot Studio, Claude) follow for one product: the general layer, and for a client
 * their additional instructions on top. An agent reads the general instructions first, then the client's.
 */
export default function ProductInstructions({ productId, productName, client }: ProductInstructionsProps) {
    const { can } = useSession()
    const layers = useSWRInstructions(productId, client?.id ?? null)

    if (layers.error && !layers.data) {
        return (
            <ErrorState
                title="Couldn’t load the instructions"
                message={`${tryGetErrorMessage(layers.error)} Check your connection and try again.`}
                onRetry={() => void layers.mutate()}
            />
        )
    }
    if (!layers.data) return <Loading loading message="Loading the instructions…" />

    const { general, client: clientLayer } = layers.data
    const update = (key: 'general' | 'client') => (saved: AgentInstructions) =>
        void layers.mutate((current) => (current ? { ...current, [key]: saved } : current), { revalidate: false })

    if (!client || !clientLayer) {
        return (
            <Card>
                <InstructionsEditor
                    key={`general-${productId}`}
                    instructions={general}
                    canEdit={can('settings.manage')}
                    label={`General instructions for ${productName}`}
                    hint="Every agent working on this product gets these first, then the client’s additional instructions. Markdown."
                    onSaved={update('general')}
                />
            </Card>
        )
    }

    return (
        <div className="space-y-6">
            <Card
                header={{
                    content: (
                        <div>
                            <span>Additional instructions for {client.name}</span>
                            <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                                Added after the general {productName} instructions: this client’s environment, target
                                database, base pattern, modules, branding, contacts (as placeholders) and agreed
                                deviations. They add to the general rules; they can’t relax them.
                            </p>
                        </div>
                    ),
                }}
            >
                <InstructionsEditor
                    key={`client-${client.id}-${productId}`}
                    instructions={clientLayer}
                    canEdit={can('clients.manage')}
                    label="Client instructions"
                    onSaved={update('client')}
                />
            </Card>
            <Card
                header={{
                    content: (
                        <div>
                            <span>General {productName} instructions</span>
                            <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                                {general.version
                                    ? `Version ${general.version}, saved ${formatDateTime(general.updatedAt)}. Shared by every client.`
                                    : 'Not written yet. Shared by every client.'}
                            </p>
                        </div>
                    ),
                    extra: can('settings.manage') && (
                        <Link
                            href={adminInstructionsPath}
                            className="text-sm font-semibold text-primary hover:underline"
                        >
                            Edit general instructions
                        </Link>
                    ),
                }}
            >
                <details>
                    <summary className="cursor-pointer text-sm font-semibold text-primary">Show them</summary>
                    <div className="mt-4">
                        {general.body ? (
                            <MarkdownContent>{general.body}</MarkdownContent>
                        ) : (
                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                An administrator writes these in Administration › Agent instructions.
                            </p>
                        )}
                    </div>
                </details>
            </Card>
        </div>
    )
}
