'use client'

import { ProductsSWRProvider } from '@/components/knowledge/reader/ArticleSWRProvider'
import { useSWRClient, useSWRClients, useSWRPeople } from '@/services/clients'
import { useClientsStore, useClientStore } from '@/stores/AppStores'
import { useClientsQueryStore, usePeopleStore } from '@/stores/LibraryStores'
import useSession from '@/utils/hooks/useSession'
import useSyncResource from '@/utils/hooks/useSyncResource'
import type { Client, ClientSummary } from '@/@types/clients/Client'
import type { Product } from '@/@types/products/Product'
import type { ProviderProps } from '@/@types/common'

interface ClientsSWRProviderProps extends ProviderProps {
    /** Server-rendered first load: every client, unfiltered (used only while the search and status are empty) */
    clients?: ClientSummary[]
    products?: Product[]
}

/** Clients matching the list's search / status → useClientsStore; products and people for tags and pickers */
export function ClientsSWRProvider({ clients, products, children }: ClientsSWRProviderProps) {
    const query = useClientsQueryStore((s) => s.query)
    const unfiltered = !query.q && !query.status
    const swr = useSWRClients(
        { q: query.q || undefined, status: query.status ?? undefined },
        { fallbackData: unfiltered ? clients : undefined },
    )
    const setData = useClientsStore((s) => s.setData)
    const setLoading = useClientsStore((s) => s.setLoading)
    const setError = useClientsStore((s) => s.setError)
    const setRefresh = useClientsStore((s) => s.setRefresh)
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })
    return (
        <ProductsSWRProvider products={products}>
            <PeopleSWRProvider>{children}</PeopleSWRProvider>
        </ProductsSWRProvider>
    )
}

interface ClientSWRProviderProps extends ProviderProps {
    clientId: string
    /** Server-rendered first load */
    client?: Client
    products?: Product[]
}

/** One client → useClientStore(clientId); products and people for tags and pickers */
export function ClientSWRProvider({ clientId, client, products, children }: ClientSWRProviderProps) {
    const swr = useSWRClient(clientId, { fallbackData: client })
    const setData = useClientStore(clientId, (s) => s.setData)
    const setLoading = useClientStore(clientId, (s) => s.setLoading)
    const setError = useClientStore(clientId, (s) => s.setError)
    const setRefresh = useClientStore(clientId, (s) => s.setRefresh)
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })
    return (
        <ProductsSWRProvider products={products}>
            <PeopleSWRProvider>{children}</PeopleSWRProvider>
        </ProductsSWRProvider>
    )
}

/** Possible owners (editors and admins) → usePeopleStore. Only loaded for people who can edit clients. */
function PeopleSWRProvider({ children }: ProviderProps) {
    const { can } = useSession()
    const swr = useSWRPeople(can('clients.manage'))
    const setData = usePeopleStore((s) => s.setData)
    const setLoading = usePeopleStore((s) => s.setLoading)
    const setError = usePeopleStore((s) => s.setError)
    const setRefresh = usePeopleStore((s) => s.setRefresh)
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })
    return <>{children}</>
}
