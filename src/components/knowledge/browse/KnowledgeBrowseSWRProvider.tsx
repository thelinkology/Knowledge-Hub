'use client'

import { useMemo } from 'react'
import { SWRConfig } from 'swr'
import { SHARED_CLIENT, type BrowseFilters } from './browseParams'
import { getArticlesUrl, getCollectionsUrl } from '@/services/knowledge'
import { getClientsUrl } from '@/services/clients'
import type { ArticleSummary } from '@/@types/knowledge/Article'
import type { ClientSummary } from '@/@types/clients/Client'
import type { KnowledgeCollection } from '@/@types/knowledge/KnowledgeCollection'
import type { ProviderProps } from '@/@types/common'

interface KnowledgeBrowseSWRProviderProps extends ProviderProps {
    /** The filters the server read from the URL (the same ones the page reads) */
    filters: BrowseFilters
    clients?: ClientSummary[]
    /** Browse view only (no ?q=); collections are left out while an article type is picked */
    collections?: KnowledgeCollection[]
    articles?: ArticleSummary[]
}

/**
 * The knowledge browser reads its lists itself (page-local): the server's first load is their SWR fallback, under
 * the keys KnowledgeBrowseClientPage's BrowseSections asks for (keep the two in step; a key that drifts is simply
 * fetched in the browser).
 */
export default function KnowledgeBrowseSWRProvider({
    filters,
    clients,
    collections,
    articles,
    children,
}: KnowledgeBrowseSWRProviderProps) {
    const fallback = useMemo(() => {
        const clientId = filters.client && filters.client !== SHARED_CLIENT ? filters.client : undefined
        const productId = filters.product || undefined
        return {
            ...(clients && { [getClientsUrl()]: clients }),
            ...(collections && { [getCollectionsUrl({ clientId, productId })]: collections }),
            ...(articles && {
                [getArticlesUrl({
                    clientId,
                    productId,
                    kind: filters.kind || undefined,
                    scope: filters.client === SHARED_CLIENT ? 'shared' : undefined,
                })]: articles,
            }),
        }
    }, [filters, clients, collections, articles])
    return <SWRConfig value={{ fallback }}>{children}</SWRConfig>
}
