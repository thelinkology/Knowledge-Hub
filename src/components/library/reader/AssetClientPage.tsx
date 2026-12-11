'use client'

import Button from '@/components/ui/Button'
import LinkButton from '@/components/ui/LinkButton'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import AssetReader from './AssetReader'
import { EditIcon, PrintIcon } from '@/configs/icons.config'
import { getAssetEditPath, libraryPath } from '@/configs/app.config'
import { useProductsStore } from '@/stores/AppStores'
import { useAssetStore } from '@/stores/LibraryStores'
import useSession from '@/utils/hooks/useSession'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import { useMutedCanvas } from '@/utils/hooks/usePageCanvas'

interface AssetClientPageProps {
    assetId: string
}

/** One library asset */
export default function AssetClientPage({ assetId }: AssetClientPageProps) {
    const { can } = useSession()
    const asset = useAssetStore(assetId, (s) => s.data)
    const error = useAssetStore(assetId, (s) => s.error)
    const refresh = useAssetStore(assetId, (s) => s.refresh)
    const products = useProductsStore((s) => s.data)
    useMutedCanvas()

    usePageBreadcrumbs([{ label: 'Library', href: libraryPath }, { label: asset?.title ?? 'Asset' }])

    if (!asset)
        return error ? (
            <ErrorState message={error} onRetry={() => void refresh()} />
        ) : (
            <Loading loading message="Opening the asset…" />
        )

    return (
        <AssetReader
            asset={asset}
            products={products}
            actions={
                <>
                    <Button
                        size="sm"
                        variant="plain"
                        icon={<PrintIcon />}
                        onClick={() => window.print()}
                        aria-label="Print or save as PDF"
                        title="Print or save as PDF"
                    />
                    {can('knowledge.manage') && (
                        <LinkButton size="sm" href={getAssetEditPath(assetId)} icon={<EditIcon />}>
                            Edit
                        </LinkButton>
                    )}
                </>
            }
        />
    )
}
