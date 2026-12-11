import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ClientSWRProvider } from '@/components/clients/ClientsSWRProviders'
import ClientClientPage from '@/components/clients/detail/ClientClientPage'
import { getClient } from '@/server/actions/clients'
import { getProducts } from '@/server/actions/products'
import { requirePagePermission } from '@/server/actions/auth'
import { isNotFound } from '@/server/utils/errors'
import { isUuid } from '@/utils/ids'

export const metadata: Metadata = { title: 'Client' }

interface ClientPageProps {
    params: Promise<{ clientId: string }>
}

/** One client; `?tab=` (overview | knowledge | library | intakes | brds | instructions | files | decisions) selects the tab */
export default async function ClientPage({ params }: ClientPageProps) {
    const user = await requirePagePermission('clients.read')
    const { clientId } = await params
    if (!isUuid(clientId)) notFound()

    const [client, products] = await Promise.all([
        getClient(clientId, user).catch((error: unknown) => {
            if (isNotFound(error)) notFound()
            throw error
        }),
        getProducts(),
    ])

    return (
        <ClientSWRProvider clientId={clientId} client={client} products={products}>
            <ClientClientPage clientId={clientId} />
        </ClientSWRProvider>
    )
}
