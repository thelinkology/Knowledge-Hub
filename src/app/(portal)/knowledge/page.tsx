import { Suspense } from 'react'
import type { Metadata } from 'next'
import { ProductsSWRProvider } from '@/components/knowledge/reader/ArticleSWRProvider'
import KnowledgeBrowseSWRProvider from '@/components/knowledge/browse/KnowledgeBrowseSWRProvider'
import KnowledgeBrowseClientPage from '@/components/knowledge/browse/KnowledgeBrowseClientPage'
import { SHARED_CLIENT, readBrowseFilters } from '@/components/knowledge/browse/browseParams'
import Loading from '@/components/shared/Loading'
import { getArticles, getCollections } from '@/server/actions/knowledge'
import { getClients } from '@/server/actions/clients'
import { getProducts } from '@/server/actions/products'
import { requirePagePermission } from '@/server/actions/auth'
import { ArticlesQuerySchema } from '@/@types/knowledge/Article'

export const metadata: Metadata = { title: 'Knowledge' }

interface KnowledgePageProps {
    searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** Browse and search knowledge (the query and filters live in the URL: ?q=&product=&client=&kind=&type=) */
export default async function KnowledgePage({ searchParams }: KnowledgePageProps) {
    const user = await requirePagePermission('knowledge.read')
    const params = await searchParams
    const filters = readBrowseFilters({ get: (name) => [params[name]].flat()[0] ?? null })

    // The first load, as the browser would ask the API for it. Search results (?q=) still load in the browser.
    const clientId = filters.client && filters.client !== SHARED_CLIENT ? filters.client : undefined
    const productId = filters.product || undefined
    const browsing = !filters.q
    const [products, clients, collections, articles] = await Promise.all([
        getProducts(),
        getClients({}, user.clientIds),
        browsing && !filters.kind ? getCollections(user, { clientId, productId }) : undefined,
        browsing
            ? getArticles(
                  user,
                  ArticlesQuerySchema.parse({
                      clientId,
                      productId,
                      kind: filters.kind || undefined,
                      scope: filters.client === SHARED_CLIENT ? 'shared' : undefined,
                  }),
              )
            : undefined,
    ])

    return (
        <ProductsSWRProvider products={products}>
            <KnowledgeBrowseSWRProvider
                filters={filters}
                clients={clients}
                collections={collections}
                articles={articles}
            >
                <Suspense fallback={<Loading loading message="Opening knowledge…" />}>
                    <KnowledgeBrowseClientPage />
                </Suspense>
            </KnowledgeBrowseSWRProvider>
        </ProductsSWRProvider>
    )
}
