import type { Metadata } from 'next'
import { ClientsSWRProvider } from '@/components/clients/ClientsSWRProviders'
import ClientsClientPage from '@/components/clients/list/ClientsClientPage'
import { getClients } from '@/server/actions/clients'
import { getProducts } from '@/server/actions/products'
import { requirePagePermission } from '@/server/actions/auth'

export const metadata: Metadata = { title: 'Clients' }

/** Every client; the first load (unfiltered, as GET /api/clients gives it) comes with the page */
export default async function ClientsPage() {
    const user = await requirePagePermission('clients.read')
    const [clients, products] = await Promise.all([getClients({}, user.clientIds), getProducts()])
    return (
        <ClientsSWRProvider clients={clients} products={products}>
            <ClientsClientPage />
        </ClientsSWRProvider>
    )
}
