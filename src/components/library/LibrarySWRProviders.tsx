'use client'

import { useSWRAssetFavorites, useSWRAssets, useSWRDiagramComponents } from '@/services/library'
import { useSWRClients } from '@/services/clients'
import {
    useAssetFavoritesStore,
    useClientOptionsStore,
    useDiagramComponentsStore,
    useLibraryStore,
} from '@/stores/LibraryStores'
import useSyncResource from '@/utils/hooks/useSyncResource'
import type { ProviderProps } from '@/@types/common'
import type { AssetSummary } from '@/@types/library/Asset'
import type { DiagramComponent } from '@/@types/library/DiagramComponent'

interface LibrarySWRProviderProps extends ProviderProps {
    /** Server-rendered first load: every asset, unfiltered (used only while the search and filters are empty) */
    assets?: AssetSummary[]
}

/** Assets matching the library's search / client / product filters → useLibraryStore (kind is filtered in the browser) */
export function LibrarySWRProvider({ assets, children }: LibrarySWRProviderProps) {
    const query = useLibraryStore((s) => s.query)
    const unfiltered = !query.q && !query.clientId && !query.productId
    const swr = useSWRAssets(
        {
            q: query.q || undefined,
            clientId: query.clientId ?? undefined,
            productId: query.productId ?? undefined,
        },
        { fallbackData: unfiltered ? assets : undefined },
    )
    const setData = useLibraryStore((s) => s.setData)
    const setLoading = useLibraryStore((s) => s.setLoading)
    const setError = useLibraryStore((s) => s.setError)
    const setRefresh = useLibraryStore((s) => s.setRefresh)
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })
    return <>{children}</>
}

interface AssetFavoritesSWRProviderProps extends ProviderProps {
    /** Server-rendered first load */
    favorites?: string[]
}

/** The signed-in person's starred assets → useAssetFavoritesStore (wrap anything that shows asset tiles or rows) */
export function AssetFavoritesSWRProvider({ favorites, children }: AssetFavoritesSWRProviderProps) {
    const swr = useSWRAssetFavorites({ fallbackData: favorites })
    const setData = useAssetFavoritesStore((s) => s.setData)
    const setLoading = useAssetFavoritesStore((s) => s.setLoading)
    const setError = useAssetFavoritesStore((s) => s.setError)
    const setRefresh = useAssetFavoritesStore((s) => s.setRefresh)
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })
    return <>{children}</>
}

/** Every client (for filters and pickers) → useClientOptionsStore */
export function ClientOptionsSWRProvider({ children }: ProviderProps) {
    const swr = useSWRClients()
    const setData = useClientOptionsStore((s) => s.setData)
    const setLoading = useClientOptionsStore((s) => s.setLoading)
    const setError = useClientOptionsStore((s) => s.setError)
    const setRefresh = useClientOptionsStore((s) => s.setRefresh)
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })
    return <>{children}</>
}

interface DiagramComponentsSWRProviderProps extends ProviderProps {
    /** Server-rendered first load */
    components?: DiagramComponent[]
}

/** Architecture diagram component types → useDiagramComponentsStore (wrap pages that show diagrams) */
export function DiagramComponentsSWRProvider({ components, children }: DiagramComponentsSWRProviderProps) {
    const swr = useSWRDiagramComponents({ fallbackData: components })
    const setData = useDiagramComponentsStore((s) => s.setData)
    const setLoading = useDiagramComponentsStore((s) => s.setLoading)
    const setError = useDiagramComponentsStore((s) => s.setError)
    const setRefresh = useDiagramComponentsStore((s) => s.setRefresh)
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })
    return <>{children}</>
}
